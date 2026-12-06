import * as vscode from 'vscode';

import { parseDocument, SPEC_DATA_FILTER, DPPMCA_FILTER, DOCUMENT_SELECTOR, type ParserResult } from './parser';
import { Preview } from './preview';
import type { State, MessageToWebview } from '../types';

// interface ParserSession {
//     promise: Promise<ParserResult>;
//     tokenSource: vscode.CancellationTokenSource | undefined;
// }
type ParserSession = ParserResult;

/** Main controller class. */
export class Controller implements vscode.FoldingRangeProvider, vscode.DocumentSymbolProvider, vscode.CustomTextEditorProvider, vscode.WebviewPanelSerializer<State> {
    private readonly subscriptions;
    private readonly previews: Preview[] = [];
    private readonly parserSessionMap: Map<string, ParserSession> = new Map();
    private readonly diagnosticCollection = vscode.languages.createDiagnosticCollection('spec-data');

    private scrollsPreviewWithEditor: boolean;

    /**
     * Returns the active (i.e., currently focused) preview, if it exists.
     */
    private get activePreview(): Preview | undefined {
        return this.previews.find(preview => preview.panel.active);
    }

    /**
     * Return the live (i.e., reused for selection) preview if it exists.
     * If multiple live previews exist, return the first one found.
     */
    private get livePreview(): Preview | undefined {
        return this.previews.find(preview => preview.mode === 'live');
    }

    constructor(context: vscode.ExtensionContext) {
        this.subscriptions = context.subscriptions;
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
            const preview = this.activePreview;
            if (preview) {
                const document = vscode.workspace.textDocuments.find(
                    document => document.uri.toString() === preview.uri.toString()
                );
                if (document) {
                    vscode.window.showTextDocument(document);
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
        const refreshPreviewCallback = (...args: unknown[]) => {
            const preview = this.findSelectedPreview(...args);
            if (preview) {
                const parserResult = this.parserSessionMap.get(preview.uri.toString());
                preview.reloadContent(preview.uri, parserResult, true);
            } else {
                vscode.window.showErrorMessage(vscode.l10n.t('Failed to find an active preview.'));
            }
        };

        /** Callback function for toggling multiple selection ('spec-data.preview.toggleMultipleSelection'). */
        const toggleMultipleSelectionCallback = (...args: unknown[]) => {
            const preview = this.findSelectedPreview(...args);
            if (preview) {
                const flag = !preview.enableMultipleSelection;
                preview.enableMultipleSelection = flag;
                preview.panel.webview.postMessage({
                    type: 'enableMultipleSelection',
                    flag: flag
                } satisfies MessageToWebview);
            } else {
                vscode.window.showErrorMessage(vscode.l10n.t('Failed to find an active preview.'));
            }
        };

        /** Callback function for toggling the right axis ('spec-data.preview.toggleRightAxis'). */
        const toggleRightAxisCallback = (...args: unknown[]) => {
            const preview = this.findSelectedPreview(...args);
            if (preview) {
                const flag = !preview.enableRightAxis;
                preview.enableRightAxis = flag;
                preview.panel.webview.postMessage({
                    type: 'enableRightAxis',
                    flag: flag,
                } satisfies MessageToWebview);
            } else {
                vscode.window.showErrorMessage(vscode.l10n.t('Failed to find an active preview.'));
            }
        };

        /** Callback function for toggling the lock state of previews ('spec-data.preview.toggleLock'). */
        const togglePreviewLockCallback = (..._args: unknown[]) => {
            const preview = this.activePreview;
            if (!preview) {
                vscode.window.showErrorMessage(vscode.l10n.t('Failed to find an active preview.'));
                return;
            }

            if (preview.mode === 'editor') {
                vscode.window.showErrorMessage(vscode.l10n.t('The custom editor cannot be locked or unlocked.'));
                return;
            }

            const filePath = preview.uri.path;
            const fileBasename = filePath.substring(filePath.lastIndexOf('/') + 1);
            if (preview.mode === 'live') {
                // If the active view is a live preview, lock the view to the file.
                preview.mode = 'locked';
                preview.panel.webview.postMessage({
                    type: 'setMode',
                    mode: 'locked',
                } satisfies MessageToWebview);
                preview.panel.title = vscode.l10n.t('[Preview] {0}', fileBasename);
            } else {
                // If the active view is not a live preview,
                // 1. close the previous live view if it exists, and then
                // 2. set the active view to live view.
                this.livePreview?.panel.dispose();

                preview.mode = 'live';
                preview.panel.webview.postMessage({
                    type: 'setMode',
                    mode: 'live',
                } satisfies MessageToWebview);
                preview.panel.title = vscode.l10n.t('Preview {0}', fileBasename);
            }
        };

        /** Event handler triggered when a text document is opened. Also fired when the language ID is manually changed. */
        const textDocumentDidOpenListener = (document: vscode.TextDocument) => {
            // console.log('Document opened: ', vscode.workspace.asRelativePath(document.uri));
            if (vscode.languages.match(DOCUMENT_SELECTOR, document)) {
                this.runParserSession(document);
            }
        };

        /** Event handler triggered when a text document is changed.  */
        const textDocumentDidChangeListener = (event: vscode.TextDocumentChangeEvent) => {
            // console.log('Document changed: ', vscode.workspace.asRelativePath(event.document.uri));
            const document = event.document;
            if (vscode.languages.match(DOCUMENT_SELECTOR, document)) {
                this.runParserSession(document);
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

        /** Event handler triggered when the active text editor changes. */
        const activeTextEditorChangeListener = (editor: vscode.TextEditor | undefined) => {
            // console.log('Active text editor changed: ', editor?.document.uri ? vscode.workspace.asRelativePath(editor.document.uri) : undefined);
            if (editor && this.livePreview && vscode.languages.match(DOCUMENT_SELECTOR, editor.document)) {
                const parserResult = this.parserSessionMap.get(editor.document.uri.toString());
                this.livePreview.reloadContent(editor.document.uri, parserResult, false);
            }
        };

        /** Event handler triggered when the visible ranges of a text editor change. */
        const textEditorVisibleRangesChangeListener = (event: vscode.TextEditorVisibleRangesChangeEvent) => {
            const now = Date.now();
            const document = event.textEditor.document;
            if (
                this.scrollsPreviewWithEditor &&
                vscode.languages.match(DOCUMENT_SELECTOR, document) &&
                now - Preview.lastScrollEditorTimeStamp > 1500 &&
                event.visibleRanges.length > 0
            ) {
                // Refrain from sending 'scrollPreview' message soon ( < 1.5 sec) after receiving 'scrollEditor' message.

                const line = event.visibleRanges[0].start.line;
                for (const preview of this.previews) {
                    // Skip if the scrolled editor is not the preview source.
                    if (preview.uri.toString() !== document.uri.toString()) { continue; }

                    // Find the first node that includes the top visible line in the editor.
                    // Note that not all nodes are expressed as HTML elements in the webview.
                    const node = preview.parserResult?.nodes?.find(node => {
                        return (
                            node.lineEnd >= line &&
                            (node.type === 'file' || node.type === 'date' || node.type === 'comment' || node.type === 'scanHead' || node.type === 'valueList' || node.type === 'scanData')
                        );
                    });
                    if (node) {
                        preview.panel.webview.postMessage({
                            type: 'scrollPreview',
                            elementId: `l${node.lineStart}`,
                        } satisfies MessageToWebview);
                    }
                }
                Preview.lastScrollPreviewTimeStamp = now;
            }
        };

        /** Event listener for when the configuration changes. */
        const configurationChangeListner = (event: vscode.ConfigurationChangeEvent) => {
            if (event.affectsConfiguration('spec-data.preview.scrollEditorWithPreview')) {
                const flag = vscode.workspace.getConfiguration('spec-data.preview').get<boolean>('scrollEditorWithPreview', true);
                const messageOut: MessageToWebview = { type: 'enableEditorScroll', flag: flag };
                for (const preview of this.previews) {
                    preview.panel.webview.postMessage(messageOut);
                }
            }
            if (event.affectsConfiguration('spec-data.preview.scrollPreviewWithEditor')) {
                this.scrollsPreviewWithEditor = vscode.workspace.getConfiguration('spec-data.preview').get<boolean>('scrollPreviewWithEditor', true);
            }
            if (event.affectsConfiguration('spec-data.preview.smoothScrolling')) {
                const flag = vscode.workspace.getConfiguration('spec-data.preview').get<boolean>('smoothScrolling', false);
                const messageOut: MessageToWebview = { type: 'setScrollBehavior', value: flag ? 'smooth' : 'auto' };
                for (const preview of this.previews) {
                    preview.panel.webview.postMessage(messageOut);
                }
            }
            for (const preview of this.previews) {
                const scope = preview.configurationScope;
                if (
                    // event.affectsConfiguration('spec-data.preview.plot.height', scope)) ||
                    event.affectsConfiguration('spec-data.preview.plot.colorScale', scope) ||
                    event.affectsConfiguration('spec-data.preview.plot.template', scope)
                ) {
                    preview.panel.webview.postMessage({
                        type: 'setTemplate',
                        template: preview.plotlyTemplate,
                        callback: 'relayout',
                    } satisfies MessageToWebview);
                }
            }
        };

        /** Event listener for when the active color theme changes. */
        const activeColorThemeChangeListener = (colorTheme: vscode.ColorTheme) => {
            if (Preview.colorThemeKind !== colorTheme.kind) {
                Preview.colorThemeKind = colorTheme.kind;
                // If the color theme kind is changed, query to change the plot template.
                for (const preview of this.previews) {
                    // According to the webview reference manual, the messages are
                    // only delivered if the webview is live (either visible or in
                    // the background with `retainContextWhenHidden`).
                    // However, it seems invisible webviews also handle the following messages.
                    preview.panel.webview.postMessage({
                        type: 'setTemplate',
                        template: preview.plotlyTemplate,
                        callback: 'relayout',
                    } satisfies MessageToWebview);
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
        // panel.webview.options = { enableScripts: true };
        const preview = new Preview(panel, 'editor', document.uri, parserResult);
        this.postCreatePreview(preview);
    }

    // Required implementation of vscode.WebviewPanelSerializer.
    public async deserializeWebviewPanel(panel: vscode.WebviewPanel, state: State): Promise<void> {
        if (!state || state.mode === undefined) {
            const message = vscode.l10n.t('Failed to restore the preview content because the previous state is not recorded.');
            const message2 = vscode.l10n.t('This tab will be closed.');
            return vscode.window.showErrorMessage([message, message2].join(' '), 'OK').then(() => panel.dispose());
        } else if (state.mode === 'live' && this.livePreview) {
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

        const preview = new Preview(panel, mode, uri, parserResult, { enableMultipleSelection, enableRightAxis });
        this.postCreatePreview(preview);
        return;
    }

    /**
     * Find the selected preview based on the arguments passed to command handlers.
     * The method returns a wrong preview when:
     * - the command is called from a preview panel (not a custom editor) and
     * - multiple view columns are used and
     * - select an UI component (button or menu item) of a inactive panel.
     * @param args Arguments passed to a command handler.
     * @returns Preview object or `undefined` if the preview cannot be guessed.
     */
    private findSelectedPreview(...args: unknown[]): Preview | undefined {
        // The arguments passed to command handlers can be a type of [Uri, { groupID: number }].
        // When the command is called from the custom editor, the URI points to the source URI
        // and thus the correct preview is found.
        // Otherwise, the URI does not point to the source file and thus preview is not found.
        if (args && args.length > 0 && args[0] instanceof vscode.Uri) {
            const uri = args[0];
            const preview = this.previews.find(preview => preview.uri.toString() === uri.toString());
            if (preview) {
                return preview;
            }
        }
        // Fallback to the active preview.
        return this.activePreview;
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

        if (mode === 'live' && this.livePreview) {
            const livePreview = this.livePreview;
            // Update the content of the existing panel.
            // If the URI is not changed,, the content won't be updated.
            const parserResult = this.parserSessionMap.get(livePreview.uri.toString());
            livePreview.reloadContent(livePreview.uri, parserResult, true);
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
            const preview = new Preview(panel, mode, uri, parserResult);
            if (showToSide && config.get<boolean>('autoLockGroup', false)) {
                vscode.commands.executeCommand('workbench.action.lockEditorGroup');
            }
            return this.postCreatePreview(preview);
        }
    }

    /**
     * Register event handlers and then make a content from source.
     * @param preview Preview object created during deserialization process or `showPreview`-type action command.
     * @returns Preview object if succeeded in parsing a file or `undefined`.
     */
    private postCreatePreview(preview: Preview) {
        this.previews.push(preview);

        preview.panel.onDidDispose(() => {
            // console.log('Preview closed: ', vscode.workspace.asRelativePath(preview.uri));
            // Remove the closed preview from the array.
            const index = this.previews.findIndex(preview2 => preview2.panel === preview.panel);
            if (index >= 0) {
                this.previews.splice(index, 1);
            }
        }, null, this.subscriptions);
    }
}

