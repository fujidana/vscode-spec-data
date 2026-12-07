import * as vscode from 'vscode';

import { parseDocument, SPEC_DATA_FILTER, DPPMCA_FILTER, DOCUMENT_SELECTOR, type ParserResult } from './parser';
import { Preview } from './preview';
import type { State } from '../types';

// interface ParserSession {
//     promise: Promise<ParserResult>;
//     tokenSource: vscode.CancellationTokenSource | undefined;
// }
type ParserSession = ParserResult;

/** Main controller class. */
export class Controller implements vscode.FoldingRangeProvider, vscode.DocumentSymbolProvider, vscode.CustomTextEditorProvider, vscode.WebviewPanelSerializer<State> {
    private readonly parserSessionMap: Map<string, ParserSession> = new Map();
    private readonly diagnosticCollection = vscode.languages.createDiagnosticCollection('spec-data');

    private scrollsPreviewWithEditor: boolean;

    constructor(context: vscode.ExtensionContext) {
        this.scrollsPreviewWithEditor = vscode.workspace.getConfiguration('spec-data.preview').get<boolean>('scrollPreviewWithEditor', true);

        Preview.extensionUri = context.extensionUri;
        Preview.colorThemeKind = vscode.window.activeColorTheme.kind;

        /** Creates a callback function for showing previews. */
        const makeShowPreviewCallback = (mode: 'live' | 'locked', showToSide: boolean) => {
            return (...args: unknown[]) => {
                // Get the URIs of source files to be shown in the preview.
                // The URI of the source file can be provided via the command
                // arguments or it can be inferred from the active editor.
                let uris: vscode.Uri[];
                if (args && args.length > 0) {
                    // Typically, the type of args is [vscode.Uri, vscode.Uri[]].
                    if (args.length >= 2 && Array.isArray(args[1]) && args[1].length > 0 && args[1].every(item => item instanceof vscode.Uri)) {
                        uris = args[1];
                        // A single "live" preview is reused for multiple URIs and thus the URIs except the last one are not needed.
                        if (mode === 'live') {
                            uris = [uris[uris.length - 1]];
                        }
                    } else if (args[0] instanceof vscode.Uri) {
                        uris = [args[0]];
                    } else {
                        vscode.window.showErrorMessage(vscode.l10n.t('Failed to parse URIs from the command arguments.'));
                        return;
                    }
                } else {
                    // If the URI is not provided via the arguments, get an URI from the active editor.
                    const editor = vscode.window.activeTextEditor;
                    if (editor) {
                        uris = [editor.document.uri];
                    } else {
                        vscode.window.showErrorMessage(vscode.l10n.t('Failed to find an active editor.'));
                        return;
                    }
                }

                // Show the preview(s).
                uris.forEach(uri => { this.showPreview(uri, mode, showToSide); });
            };
        };

        /** Callback function for showing source files from previews ('spec-data.preview.showSource'). */
        const showSourceCallback = (..._args: unknown[]) => {
            const preview = Preview.activePreview;
            if (preview) {
                const editor = vscode.window.visibleTextEditors.find(editor => editor.document.uri.toString() === preview.uri.toString());
                if (editor) {
                    vscode.window.showTextDocument(editor.document, editor.viewColumn);
                } else {
                    vscode.window.showTextDocument(preview.uri);
                }
            } else {
                vscode.window.showErrorMessage(vscode.l10n.t('Failed to find an active preview.'));
            }
        };

        /** Callback function for reopening files with the custom editor ('spec-data.preview.reopenAsPreview'). */
        const reopenAsPreviewCallback = (..._args: unknown[]) => {
            vscode.commands.executeCommand('reopenActiveEditorWith', 'spec-data.preview.editor');
        };

        /** Callback function for reopening files with the built-in editor ('spec-data.preview.reopenAsSource'). */
        const reopenAsSourceCallback = (..._args: unknown[]) => {
            vscode.commands.executeCommand('workbench.action.reopenTextEditor');
        };

        /** Callback function for refreshing previews ('spec-data.preview.refresh'). */
        const refreshPreviewCallback = (..._args: unknown[]) => {
            const preview = Preview.activePreview;
            if (preview) {
                const parserResult = this.parserSessionMap.get(preview.uri.toString());
                preview.reloadContent(preview.uri, parserResult);
            } else {
                vscode.window.showErrorMessage(vscode.l10n.t('Failed to find an active preview.'));
            }
        };

        /** Callback function for toggling multiple selection ('spec-data.preview.toggleMultipleSelection'). */
        const toggleMultipleSelectionCallback = (..._args: unknown[]) => {
            const preview = Preview.activePreview;
            if (preview) {
                preview.enableMultipleSelection = !preview.enableMultipleSelection;
            } else {
                vscode.window.showErrorMessage(vscode.l10n.t('Failed to find an active preview.'));
            }
        };

        /** Callback function for toggling the right axis ('spec-data.preview.toggleRightAxis'). */
        const toggleRightAxisCallback = (..._args: unknown[]) => {
            const preview = Preview.activePreview;
            if (preview) {
                preview.enableRightAxis = !preview.enableRightAxis;
            } else {
                vscode.window.showErrorMessage(vscode.l10n.t('Failed to find an active preview.'));
            }
        };

        /** Callback function for toggling the lock state of previews ('spec-data.preview.toggleLock'). */
        const togglePreviewLockCallback = (..._args: unknown[]) => {
            const preview = Preview.activePreview;
            if (!preview) {
                vscode.window.showErrorMessage(vscode.l10n.t('Failed to find an active preview.'));
                return;
            }

            const oldValue = preview.mode;
            if (oldValue === 'editor') {
                vscode.window.showErrorMessage(vscode.l10n.t('The custom editor cannot be locked or unlocked.'));
                return;
            } else if (oldValue === 'live') {
                preview.mode = 'locked';
            } else {
                // If the active view is not a live preview, close the previous
                // live view if it exists, and then set the active view to live.
                Preview.livePreview?.panel.dispose();
                preview.mode = 'live';
            }
        };

        /** Event handler triggered when a text document is opened. Also fired when the language ID is manually changed. */
        const textDocumentDidOpenListener = (document: vscode.TextDocument) => {
            // console.log('Document opened: ', vscode.workspace.asRelativePath(document.uri));
            if (vscode.languages.match(DOCUMENT_SELECTOR, document)) {
                this.runParserSession(document);

                // Reload the content of the preview when the language ID is 
                // manually changed. A newly opened document usually does not
                // have corresponding previews.
                for (const preview of Preview.previews) {
                    if (preview.uri.toString() === document.uri.toString()) {
                        const parserResult = this.parserSessionMap.get(document.uri.toString());
                        preview.reloadContent(document.uri, parserResult);
                    }
                }
            }
        };

        /** Event handler triggered when a text document is changed.  */
        const textDocumentDidChangeListener = (event: vscode.TextDocumentChangeEvent) => {
            // console.log('Document changed: ', vscode.workspace.asRelativePath(event.document.uri));
            const document = event.document;
            if (vscode.languages.match(DOCUMENT_SELECTOR, document)) {
                this.runParserSession(document);

                const config = vscode.workspace.getConfiguration('spec-data.preview', document);
                if (config.get<string>('reloadOnUpdate', 'onSave') === 'onEdit') {
                    for (const preview of Preview.previews) {
                        if (preview.uri.toString() === document.uri.toString()) {
                            const parserResult = this.parserSessionMap.get(document.uri.toString());
                            preview.reloadContent(document.uri, parserResult);
                        }
                    }
                }
            }
        };

        /** Event handler triggered when a text document is closed. Also fired when the language ID is manually changed. */
        const textDocumentDidCloseListener = (document: vscode.TextDocument) => {
            // console.log('Document closed: ', vscode.workspace.asRelativePath(document.uri));
            if (vscode.languages.match(DOCUMENT_SELECTOR, document)) {
                this.parserSessionMap.delete(document.uri.toString());
                this.diagnosticCollection.delete(document.uri);
            }
        };

        /** Event handler triggered when a text document is saved. */
        const textDocumentDidSaveListener = (document: vscode.TextDocument) => {
            // console.log('Document saved: ', vscode.workspace.asRelativePath(document.uri));
            if (vscode.languages.match(DOCUMENT_SELECTOR, document)) {
                const config = vscode.workspace.getConfiguration('spec-data.preview', document);
                if (config.get<string>('reloadOnUpdate', 'onSave') === 'onSave') {
                    for (const preview of Preview.previews) {
                        if (preview.uri.toString() === document.uri.toString()) {
                            const parserResult = this.parserSessionMap.get(document.uri.toString());
                            preview.reloadContent(document.uri, parserResult);
                        }
                    }
                }
            }
        };

        /** Event handler triggered when the active text editor changes. */
        const activeTextEditorChangeListener = (editor: vscode.TextEditor | undefined) => {
            const livePreview = Preview.livePreview;
            // console.log('Active text editor changed: ', editor?.document.uri ? vscode.workspace.asRelativePath(editor.document.uri) : undefined);
            if (editor && livePreview && vscode.languages.match(DOCUMENT_SELECTOR, editor.document)) {
                // If the source URI is the same as the preview URI, do not reload.
                if (editor.document.uri.toString() === livePreview.uri.toString()) { return; }

                const parserResult = this.parserSessionMap.get(editor.document.uri.toString());
                livePreview.reloadContent(editor.document.uri, parserResult);
            }
        };

        /** Event handler triggered when the visible ranges of a text editor change. */
        const textEditorVisibleRangesChangeListener = (event: vscode.TextEditorVisibleRangesChangeEvent) => {
            const now = Date.now();
            const document = event.textEditor.document;

            // Refrain from sending 'scrollPreview' message soon ( < 1.5 sec) after receiving 'scrollEditor' message.
            if (
                this.scrollsPreviewWithEditor &&
                vscode.languages.match(DOCUMENT_SELECTOR, document) &&
                now - Preview.lastScrollEditorTimeStamp > 1500 &&
                event.visibleRanges.length > 0
            ) {
                const line = event.visibleRanges[0].start.line;
                for (const preview of Preview.previews) {
                    // Skip if the scrolled editor is not the preview source.
                    if (preview.uri.toString() !== document.uri.toString()) { continue; }

                    preview.scrollToLine(line);
                }
                Preview.lastScrollPreviewTimeStamp = now;
            }
        };

        /** Event listener for when the configuration changes. */
        const configurationChangeListner = (event: vscode.ConfigurationChangeEvent) => {
            if (event.affectsConfiguration('spec-data.preview.scrollEditorWithPreview')) {
                const flag = vscode.workspace.getConfiguration('spec-data.preview').get<boolean>('scrollEditorWithPreview', true);
                Preview.previews.forEach(preview => { preview.enableEditorScroll = flag; });
            }

            if (event.affectsConfiguration('spec-data.preview.scrollPreviewWithEditor')) {
                this.scrollsPreviewWithEditor = vscode.workspace.getConfiguration('spec-data.preview').get<boolean>('scrollPreviewWithEditor', true);
            }

            if (event.affectsConfiguration('spec-data.preview.smoothScrolling')) {
                const flag = vscode.workspace.getConfiguration('spec-data.preview').get<boolean>('smoothScrolling', false);
                Preview.previews.forEach(preview => { preview.smoothScrolling = flag; });
            }

            for (const preview of Preview.previews) {
                const scope = preview.configurationScope;

                if (
                    // event.affectsConfiguration('spec-data.preview.plot.height', scope)) ||
                    event.affectsConfiguration('spec-data.preview.plot.colorScale', scope) ||
                    event.affectsConfiguration('spec-data.preview.plot.template', scope)
                ) {
                    preview.applyPlotlyTemplate('relayout');
                }
            }
        };

        /** Event listener for when the active color theme changes. */
        const activeColorThemeChangeListener = (colorTheme: vscode.ColorTheme) => {
            if (Preview.colorThemeKind !== colorTheme.kind) {
                Preview.colorThemeKind = colorTheme.kind;
                // If the color theme kind is changed, query to change the plot template.
                for (const preview of Preview.previews) {
                    // According to the webview reference manual, the messages are
                    // only delivered if the webview is live (either visible or in
                    // the background with `retainContextWhenHidden`).
                    // However, it seems invisible webviews also handle the following messages.
                    preview.applyPlotlyTemplate('relayout');
                }
            }
        };

        // Parse all open documents here since the `onDidOpenTextDocument`
        // event is not fired when the extension is activated by opening a file
        // the extension supports.
        for (const document of vscode.workspace.textDocuments) {
            if (vscode.languages.match(DOCUMENT_SELECTOR, document)) {
                this.runParserSession(document);
            }
        }

        // Register providers and commands.
        const customEditorOption: { webviewOptions: vscode.WebviewPanelOptions } = {
            webviewOptions: {
                retainContextWhenHidden: vscode.workspace.getConfiguration('spec-data.preview').get<boolean>('retainContextWhenHidden', false),
            },
        };

        context.subscriptions.push(
            // Register command handlers for showing preview and other actions.
            vscode.commands.registerCommand('spec-data.showPreview', makeShowPreviewCallback('live', false)),
            vscode.commands.registerCommand('spec-data.showPreviewToSide', makeShowPreviewCallback('live', true)),
            vscode.commands.registerCommand('spec-data.showLockedPreview', makeShowPreviewCallback('locked', false)),
            vscode.commands.registerCommand('spec-data.showLockedPreviewToSide', makeShowPreviewCallback('locked', true)),
            vscode.commands.registerCommand('spec-data.preview.toggleLock', togglePreviewLockCallback),
            vscode.commands.registerCommand('spec-data.preview.showSource', showSourceCallback),
            vscode.commands.registerCommand('spec-data.reopenAsPreview', reopenAsPreviewCallback),
            vscode.commands.registerCommand('spec-data.reopenAsSource', reopenAsSourceCallback),
            vscode.commands.registerCommand('spec-data.preview.refresh', refreshPreviewCallback),
            vscode.commands.registerCommand('spec-data.preview.toggleMultipleSelection', toggleMultipleSelectionCallback),
            vscode.commands.registerCommand('spec-data.preview.toggleRightAxis', toggleRightAxisCallback),
            // Register providers.
            vscode.languages.registerFoldingRangeProvider([SPEC_DATA_FILTER, DPPMCA_FILTER], this),
            vscode.languages.registerDocumentSymbolProvider([SPEC_DATA_FILTER, DPPMCA_FILTER], this),
            vscode.window.registerCustomEditorProvider('spec-data.preview.editor', this, customEditorOption),
            vscode.window.registerWebviewPanelSerializer('spec-data.preview.panel', this),
            // Register event listeners.
            vscode.workspace.onDidOpenTextDocument(textDocumentDidOpenListener),
            vscode.workspace.onDidChangeTextDocument(textDocumentDidChangeListener),
            vscode.workspace.onDidCloseTextDocument(textDocumentDidCloseListener),
            vscode.workspace.onDidSaveTextDocument(textDocumentDidSaveListener),
            vscode.window.onDidChangeActiveTextEditor(activeTextEditorChangeListener),
            vscode.window.onDidChangeTextEditorVisibleRanges(textEditorVisibleRangesChangeListener),
            vscode.window.onDidChangeActiveColorTheme(activeColorThemeChangeListener),
            vscode.workspace.onDidChangeConfiguration(configurationChangeListner),
            // Other disposables.
            this.diagnosticCollection,
        );
    }

    // Required implementation of vscode.FoldingRangeProvider.
    public provideFoldingRanges(document: vscode.TextDocument, _context: vscode.FoldingContext, token: vscode.CancellationToken): vscode.ProviderResult<vscode.FoldingRange[]> {
        if (token.isCancellationRequested) { return; }

        return this.parserSessionMap.get(document.uri.toString())?.foldingRanges;
        // return this.parserSessionMap.get(document.uri.toString())?.promise.then(result => result?.foldingRanges);
    }

    // Required implementation of vscode.DocumentSymbolProvider.
    public provideDocumentSymbols(document: vscode.TextDocument, token: vscode.CancellationToken): vscode.ProviderResult<vscode.SymbolInformation[] | vscode.DocumentSymbol[]> {
        if (token.isCancellationRequested) { return; }

        return this.parserSessionMap.get(document.uri.toString())?.documentSymbols;
        // return this.parserSessionMap.get(document.uri.toString())?.promise.then(result => result?.documentSymbols);
    }

    // Required implementation of vscode.CustomTextEditorProvider.
    public async resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel, token: vscode.CancellationToken): Promise<void> {
        // console.log('Resolving custom editor for document: ', vscode.workspace.asRelativePath(document.uri));
        if (token.isCancellationRequested) { return; }

        // It appears that this method is called after `onDidOpenTextDocument`
        // event and thus, the document is already parsed.
        // const parserResult = await this.parserSessionMap.get(document.uri.toString())?.promise;
        const parserResult = this.parserSessionMap.get(document.uri.toString());

        // Show the preview.
        new Preview(panel, 'editor', document.uri, parserResult);
    }

    // Required implementation of vscode.WebviewPanelSerializer.
    public async deserializeWebviewPanel(panel: vscode.WebviewPanel, state: State): Promise<void> {
        if (!state || state.mode === undefined) {
            const message = vscode.l10n.t('Failed to restore the preview content because the previous state is not recorded.');
            const message2 = vscode.l10n.t('This tab will be closed.');
            return vscode.window.showErrorMessage([message, message2].join(' '), 'OK').then(() => panel.dispose());
        } else if (state.mode === 'live' && Preview.livePreview) {
            // When a preview tab carried over form the previous session is
            // hidden behind another tab, deserialization is deferred until the
            // tab is focused. During that time, another live preview can be
            // created. In such cases, the deserialized preview will be closed
            // to avoid having multiple live previews.
            const message = vscode.l10n.t('Another preview tab already exists.');
            const message2 = vscode.l10n.t('This tab will be closed.');
            return vscode.window.showWarningMessage([message, message2].join(' '), 'OK').then(() => { panel.dispose(); });
        }

        // Open the document without showing it in the editor. This triggers
        // the `onDidOpenTextDocument` event and thus, a parser session is
        // created.
        const uri = vscode.Uri.parse(state.sourceUri, true);
        await vscode.workspace.openTextDocument(uri);
        const parserResult = this.parserSessionMap.get(uri.toString());

        if (parserResult?.nodes === undefined) {
            const message = vscode.l10n.t('Failed to parse file "{0}".', vscode.workspace.asRelativePath(uri));
            const message2 = vscode.l10n.t('This tab will be closed.');
            return vscode.window.showErrorMessage([message, message2].join(' '), 'OK').then(() => { panel.dispose(); });
        }

        const { mode, enableMultipleSelection, enableRightAxis } = state;

        new Preview(panel, mode, uri, parserResult, { enableMultipleSelection, enableRightAxis });
        return;
    }

    /**
     * Parse the document content.
     * Cancellation token is integrated.
     */
    private runParserSession(document: vscode.TextDocument): void {
        const uriString = document.uri.toString();

        // // Create a new update session.
        // const tokenSource = new vscode.CancellationTokenSource();
        // const promise = new Promise<ParserResult>(resolve => resolve(
        //     parseDocument(document, this.diagnosticCollection, tokenSource.token)
        // ));
        // const newSession: ParserSession = { promise, tokenSource };
        // newSession.promise.finally(() => {
        //     // Attach a callback that cleans up the cancellation token when update is finished.
        //     tokenSource.dispose();
        //     newSession.tokenSource = undefined;
        // });
        // // If the previous session exists and it is still running, cancel it.
        // this.parserSessionMap.get(uriString)?.tokenSource?.cancel();
        // // Update the map object with the latest session.
        // this.parserSessionMap.set(uriString, newSession);

        this.parserSessionMap.set(uriString, parseDocument(document, this.diagnosticCollection));
    }

    /**
     * Show a preview. If the new preview is for live and another live preview preexists,
     * the preexisting panel is reused. Else a new panel is created.
     * @param uri Source file URI.
     * @param mode Preview mode, either `"live"` or `"locked"`.
     * @param showToSide Flag whether the new preview panel is shown to side (`true`) or in the active editor (`false`).
     * @returns Preview object or `undefined` if failed to parse the file.
     */
    private async showPreview(uri: vscode.Uri, mode: 'live' | 'locked', showToSide: boolean) {
        // Open the document without showing it in the editor. This triggers
        // the `onDidOpenTextDocument` event and thus, a parser session is
        // created.
        await vscode.workspace.openTextDocument(uri);
        const parserResult = this.parserSessionMap.get(uri.toString());

        if (mode === 'live' && Preview.livePreview) {
            const livePreview = Preview.livePreview;
            // Update the content of the existing panel.
            // If the URI is not changed,, the content won't be updated.
            const parserResult = this.parserSessionMap.get(livePreview.uri.toString());
            livePreview.reloadContent(livePreview.uri, parserResult);
            livePreview.panel.reveal();
            return livePreview;
        } else {
            // Else create a new webview panel.
            if (mode === 'locked' && parserResult?.nodes === undefined) {
                const message = vscode.l10n.t('Failed to parse file "{0}".', vscode.workspace.asRelativePath(uri));
                vscode.window.showErrorMessage(message);
                return;
            }

            const config = vscode.workspace.getConfiguration('spec-data.preview');
            const panel = vscode.window.createWebviewPanel(
                'spec-data.preview.panel',
                'Preview spec data',
                showToSide ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active,
                {
                    // localResourceRoots: [this.extensionUri],
                    retainContextWhenHidden: config.get<boolean>('retainContextWhenHidden', false),
                }
            );
            new Preview(panel, mode, uri, parserResult);

            if (showToSide && config.get<boolean>('autoLockGroup', false)) {
                vscode.commands.executeCommand('workbench.action.lockEditorGroup');
            }
        }
    }
}

