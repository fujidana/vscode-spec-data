import * as vscode from 'vscode';
import type { Template } from 'plotly.js';

import dataTemplateJson from './template-data.json';
import layoutTemplateJson from './template-layout.json';
import { SPEC_DATA_FILTER, type ParseResult, type Node } from './parser';
import type { GraphMode, MessageFromWebview, MessageToWebview } from '../types';

type ColorThemeKindLabel = 'light' | 'dark' | 'highContrast' | 'highContrastLight';

const defaultDataTemplate: { [key in ColorThemeKindLabel]: NonNullable<Template['data']> } = dataTemplateJson;
const defaultLayoutTemplate: { [key in ColorThemeKindLabel]: NonNullable<Template['layout']> } = layoutTemplateJson;

interface PreviewOption {
    enableMultipleSelection: boolean;
    enableRightAxis: boolean;
}

export class Preview {
    static previews: Preview[] = [];
    static extensionUri: vscode.Uri;
    static colorThemeKind: vscode.ColorThemeKind;
    static lastScrollPreviewTimeStamp = 0;
    static lastScrollEditorTimeStamp = 0;

    /** Returns the active (i.e., currently focused) preview, if it exists. */
    public static get activePreview(): Preview | undefined {
        return Preview.previews.find(preview => preview.panel.active);
    }

    /**
     * Return the live (i.e., reused for selection) preview if it exists.
     * If multiple live previews exist, return the first one found.
     */
    public static get livePreview(): Preview | undefined {
        return Preview.previews.find(preview => preview.mode === 'live');
    }

    readonly panel: vscode.WebviewPanel;
    private _mode: 'live' | 'locked' | 'editor';
    private _uri: vscode.Uri;
    private _parseResult: ParseResult | undefined;
    private _enableMultipleSelection: boolean;
    private _enableRightAxis: boolean;
    private readonly subscriptions: vscode.Disposable[] = [];

    /** Returns the mode of the preview. */
    public get mode(): Preview['_mode'] {
        return this._mode;
    }

    /** Sets the mode of the preview and sends a message to the webview. */
    public set mode(value: Preview['_mode']) {
        if (this._mode === 'editor') {
            if (value === 'live' || value === 'locked') {
                vscode.window.showErrorMessage(vscode.l10n.t('The custom editor cannot be locked or unlocked.'));
                return;
            }
        } else if (value === 'editor') {
            vscode.window.showErrorMessage(vscode.l10n.t('The preview panel cannot be switched to the custom editor.'));
            return;
        }

        this.panel.webview.postMessage({
            type: 'setMode',
            mode: value,
        } satisfies MessageToWebview);

        this._mode = value;

        this.updatePanelTitleAndIcon();
    }

    /** Returns the URI of the preview. */
    public get uri(): vscode.Uri {
        return this._uri;
    }

    /** Returns the parser result of the preview. */
    public get parseResult(): ParseResult | undefined {
        return this._parseResult;
    }

    /** Returns the multiple selection state of the preview. */
    public get enableMultipleSelection(): boolean {
        return this._enableMultipleSelection;
    }

    /** Sets the multiple selection state of the preview and sends a message to the webview. */
    public set enableMultipleSelection(value: boolean) {
        this.panel.webview.postMessage({
            type: 'enableMultipleSelection',
            flag: value
        } satisfies MessageToWebview);

        this._enableMultipleSelection = value;
    }

    /** Returns the right axis state of the preview. */
    public get enableRightAxis(): boolean {
        return this._enableRightAxis;
    }

    /** Sets the right axis state of the preview and sends a message to the webview. */
    public set enableRightAxis(value: boolean) {
        this.panel.webview.postMessage({
            type: 'enableRightAxis',
            flag: value
        } satisfies MessageToWebview);

        this._enableRightAxis = value;
    }

    /** Sends a message to the webview to enable or disable the editor scroll. Setter only. */
    public set enableEditorScroll(value: boolean) {
        this.panel.webview.postMessage({
            type: 'enableEditorScroll',
            flag: value,
        } satisfies MessageToWebview);
    }

    /** Sends a message to the webview to set the smooth scrolling behavior. Setter only. */
    public set smoothScrolling(value: boolean) {
        this.panel.webview.postMessage({
            type: 'setScrollBehavior',
            value: value ? 'smooth' : 'auto'
        } satisfies MessageToWebview);
    }

    // /** Returns the source document of the preview, or undefined if the document is not open in the editor. */
    // public get document(): vscode.TextDocument | undefined {
    //     return vscode.workspace.textDocuments.find(
    //         document => document.uri.toString() === this.uri.toString()
    //     );
    // }

    /** Returns the configuration scope based on the URI and language ID of the preview source. */
    public get configurationScope(): vscode.ConfigurationScope | undefined {
        return this.parseResult ? { languageId: this.parseResult.language, uri: this.uri } : undefined;
    }

    /**
     * Creates a new preview.
     * @param panel The webview panel for the preview.
     * @param mode The mode of the preview.
     * @param uri The URI of the source file.
     * @param parseResult The result of parsing the source file.
     * @param previewOption The options for the preview.
     */
    constructor(panel: vscode.WebviewPanel, mode: Preview['mode'], uri: vscode.Uri, parseResult: ParseResult | undefined, previewOption?: PreviewOption) {
        this.panel = panel;
        this._mode = mode;
        this._uri = uri;
        this._parseResult = parseResult;

        if (previewOption) {
            this._enableMultipleSelection = previewOption.enableMultipleSelection;
            this._enableRightAxis = previewOption.enableRightAxis;
        } else {
            const scope = this.configurationScope;
            const config = vscode.workspace.getConfiguration('spec-data.preview.plot', scope);
            this._enableMultipleSelection = config.get<boolean>('enableMultipleSelection', false);
            this._enableRightAxis = config.get<boolean>('enableRightAxis', false);
        }

        Preview.previews.push(this);

        this.panel.onDidDispose(() => {
            // console.log('Preview closed: ', vscode.workspace.asRelativePath(this.uri));
            // Remove the closed preview from the array.
            const index = Preview.previews.findIndex(previewInContainer => previewInContainer.panel === this.panel);
            if (index >= 0) {
                Preview.previews.splice(index, 1);
            }
            this.subscriptions.forEach(disposable => { disposable.dispose(); });
        }, null, this.subscriptions);

        this.panel.webview.onDidReceiveMessage((messageIn: MessageFromWebview) => {
            // Do nothing if the parsing fails.
            if (this.parseResult?.nodes === undefined) { return; }

            if (messageIn.type === 'scrollEditor') {
                const now = Date.now();
                if (now - Preview.lastScrollPreviewTimeStamp > 1500) {
                    // Ignore 'scrollEditor' message soon ( < 1.5 sec) after sending 'scrollPreview' command.
                    for (const editor of vscode.window.visibleTextEditors) {
                        if (editor.document.uri.toString() === this.uri.toString()) {
                            editor.revealRange(new vscode.Range(messageIn.line, 0, messageIn.line, 0), vscode.TextEditorRevealType.AtTop);
                        }
                    }
                    Preview.lastScrollEditorTimeStamp = now;
                }
            } else if (messageIn.type === 'requestData') {
                let index = 0;
                const node = this.parseResult.nodes.find(node => node.type === 'scanData' && index++ === messageIn.graphNumber);
                if (node && node.type === 'scanData' && node.data.length) {
                    if (messageIn.plotType === 'line') {
                        // Send back the selected data for line plot.
                        const { x: xIndex, y1: y1Indexes, y2: y2Indexes } = messageIn.selections;

                        const xData = (xIndex >= 0 && xIndex < node.data.length) ?
                            { label: node.headers[xIndex], array: node.data[xIndex] } :
                            undefined; // { label: 'point', array: Array(node.data[0].length).fill(0).map((_x, i) => i) };
                        const y1Data = y1Indexes.filter(y_i => y_i < node.data.length).map(y_i => { return { label: node.headers[y_i], array: node.data[y_i] }; });
                        const y2Data = y2Indexes.filter(y_i => y_i < node.data.length).map(y_i => { return { label: node.headers[y_i], array: node.data[y_i] }; });

                        this.panel.webview.postMessage({
                            type: 'updatePlot',
                            plotType: 'line',
                            graphNumber: messageIn.graphNumber,
                            x: xData,
                            y1: y1Data,
                            y2: y2Data,
                            action: messageIn.callback,
                        } satisfies MessageToWebview);
                    } else if (messageIn.plotType === 'heatmap' && messageIn.dataType === 'mesh-scan') {
                        // Send back the selected data for heatmap, after reshaping the selected 1D data into a 2D array.

                        // if (node.subtype !== 'serial') { return; }
                        if (messageIn.selection < 0 || messageIn.selection >= node.data.length || !node.parameter || node.parameter.macro !== 'mesh') { return; }

                        const expectedLength = (node.parameter.interval0 + 1) * (node.parameter.interval1 + 1);
                        const selectedData = node.data[messageIn.selection];
                        let tmpData: (number | null)[];
                        if (selectedData.length === expectedLength) {
                            tmpData = selectedData;
                        } else if (selectedData.length < expectedLength) {
                            tmpData = selectedData.concat(new Array(expectedLength - selectedData.length).fill(null));
                        } else {
                            // console.log('The length of the selected data is longer than expected. The extra data will be ignored.');
                            tmpData = selectedData.slice(0, expectedLength);
                        }

                        // Reshape the selected 1D data into a 2D array for heatmap.
                        const zData: (number | null)[][] = [];
                        for (let i = 0; i < node.parameter.interval1 + 1; i++) {
                            zData.push(tmpData.slice(i * (node.parameter.interval0 + 1), (i + 1) * (node.parameter.interval0 + 1)));
                        }

                        // Send the data to webview.
                        this.panel.webview.postMessage({
                            type: 'updatePlot',
                            plotType: 'heatmap',
                            dataType: 'grid',
                            graphNumber: messageIn.graphNumber,
                            x: {
                                label: node.headers[0],
                                start: node.parameter.start0,
                                delta: (node.parameter.finish0 - node.parameter.start0) / node.parameter.interval0,
                            },
                            y: {
                                label: node.headers[1],
                                start: node.parameter.start1,
                                delta: (node.parameter.finish1 - node.parameter.start1) / node.parameter.interval1,
                            },
                            z: {
                                label: node.headers[messageIn.selection],
                                array: zData,
                            },
                            action: messageIn.callback,
                        } satisfies MessageToWebview);
                    } else if ((messageIn.plotType === 'heatmap' || messageIn.plotType === 'contour') && messageIn.dataType === 'grid') {
                        // Send back the original 2D array for a heatmap or contour plot.
                        // X- and Y-scales are not configurable in this format.

                        // if (node.subtype !== 'matrix-xy' && node.subtype !== 'matrix-yx') { return; }

                        this.panel.webview.postMessage({
                            type: 'updatePlot',
                            plotType: messageIn.plotType,
                            dataType: 'grid',
                            graphNumber: messageIn.graphNumber,
                            transposed: node.subtype === 'matrix-yx',
                            z: {
                                // label: undefined,
                                array: node.data,
                            },
                            action: messageIn.callback,
                        } satisfies MessageToWebview);
                    } else if ((messageIn.plotType === 'heatmap' || messageIn.plotType === 'contour') && messageIn.dataType === 'xyz') {
                        // Send back a set of 1D arrays of X, Y, and Z for a heatmap or contour plot.
                        const { x: xIndex, y: yIndex, z: zIndex } = messageIn.selections;
                        this.panel.webview.postMessage({
                            type: 'updatePlot',
                            plotType: messageIn.plotType,
                            dataType: 'xyz',
                            graphNumber: messageIn.graphNumber,
                            x: { label: node.headers[xIndex], array: node.data[xIndex] },
                            y: { label: node.headers[yIndex], array: node.data[yIndex] },
                            z: { label: node.headers[zIndex], array: node.data[zIndex] },
                            action: messageIn.callback,
                        } satisfies MessageToWebview);
                    }
                }
            } else if (messageIn.type === 'contentLoaded') {
                // This will be called not only when the webview is created but
                // also when it is revealed after it is hidden.

                const scope = this.configurationScope;
                const config = vscode.workspace.getConfiguration('spec-data.preview', scope);

                // Send the editor scroll setting to the webview.
                this.enableEditorScroll = config.get<boolean>('scrollEditorWithPreview', true);

                // Send the smooth scrolling setting to the webview.
                this.smoothScrolling = config.get<boolean>('smoothScrolling', false);

                // Send the template for the color scale to the webview and
                // request the webview to render graphs.
                this.applyPlotlyTemplate('newPlot');
            }
        }, null, this.subscriptions);

        this.updateWebviewContent();
    }

    /**
     * Reloads the content of the preview with the given URI and parser result.
     */
    public reloadContent(uri: vscode.Uri, parseResult: ParseResult | undefined) {
        this._uri = uri;
        this._parseResult = parseResult;

        this.updateWebviewContent();
    }

    private updatePanelTitleAndIcon() {
        const filePath = this.uri.path;
        const fileBasename = filePath.substring(filePath.lastIndexOf('/') + 1);
        if (this.mode === 'live') {
            this.panel.title = vscode.l10n.t('Preview {0}', fileBasename);
            this.panel.iconPath = new vscode.ThemeIcon('graph-scatter');
        } else if (this.mode === 'locked') {
            this.panel.title = vscode.l10n.t('[Preview] {0}', fileBasename);
            this.panel.iconPath = new vscode.ThemeIcon('graph-scatter');
        } else if (this.mode === 'editor') {
            this.panel.iconPath = new vscode.ThemeIcon('graph-line');
        }
    }

    private updateWebviewContent() {
        const webview = this.panel.webview;

        function sanitizedString(text: string) {
            // const charactersReplacedWith = ['&amp;', '&lt;', '&gt;', '&quot;', '&#39;'];
            // return text.replace(/[&<>"']/g, (match) => charactersReplacedWith['&<>"\''.indexOf(match)]);
            return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        }

        function attributesForNode(node: Node) {
            return `id="l${node.lineStart}" class="${node.type}"`;
        }

        this.updatePanelTitleAndIcon();

        if (this.parseResult?.nodes === undefined) {
            const commandStr =
                this.mode === 'editor' ?
                    // const commandStr = `<a href="command:workbench.action.reopenWithEditor">Reopen Editor With...</a>`;
                    `<a href="command:spec-data.reopenAsSource">${vscode.l10n.t('Reopen as Text')}</a>` :
                    `<a href="command:spec-data.preview.showSource">${vscode.l10n.t('Show Source')}</a>`;

            webview.options = { enableCommandUris: true, enableScripts: false };
            webview.html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none';">
    <title>spec data Preview (Failed to Parse)</title>
</head>
<body>
    <h2>${vscode.l10n.t('Failed to parse the file')}</h2>
    <p>${sanitizedString(this.uri.path)}</p>
    <p>${vscode.l10n.t('Check and fix the source file. You can use \"{0}\" command to open it with the default text editor.', commandStr)}</p>
</body>
</html>`;
        } else {
            const nameLists: { [name: string]: string[] } = {};
            const mnemonicLists: { [name: string]: string[] } = {};

            const scope = this.configurationScope;
            const config = vscode.workspace.getConfiguration('spec-data.preview', scope);
            const hideTable = config.get<boolean>('table.hide', true);
            const columnsPerRow = config.get<number>('table.columnsPerRow', 8);
            const maximumPlots = config.get<number>('plot.maximumNumberOfPlots', 25);
            const plotHeight = config.get<number>('plot.height', 400);

            // Sanitize strings directly used in HTML attributes. Since VS Code's
            // settings editor blocks invalid values, this check may be redundant.
            const headerType = (
                text => text === 'Name' || text === 'Mnemonic' || text === 'None' ? text : 'Mnemonic'
            )(config.get<string>('table.headerType', 'Mnemonic'));
            const exportFormat = (
                fmt => fmt === 'png' || fmt === 'jpeg' || fmt === 'webp' || fmt === 'svg' || fmt === 'full-json' ? fmt : 'png'
            )(config.get<string>('plot.exportFormat', 'png'));

            // Apply CSP regardless of user settings when in untrusted workspaces.
            const metaCspStr = !vscode.workspace.isTrusted || config.get<boolean>('applyContentSecurityPolicy', true)
                ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src blob: data:; style-src 'unsafe-inline'; script-src ${webview.cspSource}; connect-src ${webview.cspSource};">`
                : '';


            // Generate the HTML content for the webview.
            // It seems that the webview is not updated and `DOMContentLoaded`
            // is not fired when the HTML source is the same as previous.
            // This can happen when the document is updated only in the 
            // number of lines.
            // To force the webview to update the document, the document 
            // version is inserted in the <head> tag.
            const htmlHeader = `<!DOCTYPE html>
<html lang="en">
<head data-version="${this.parseResult.version}" data-mode="${this.mode}" data-plot-height="${Number(plotHeight)}" data-source-uri="${this.uri.toString()}" data-language="${sanitizedString(this.parseResult.language)}" data-enable-multiple-selection="${Number(this.enableMultipleSelection)}" data-enable-right-axis="${Number(this.enableRightAxis)}" data-plot-export-format="${exportFormat}">
    <meta charset="UTF-8">
    ${metaCspStr}
    <title>spec data Preview</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <style>
th {
    text-align: left;
}
td.numeric {
    text-align: right;
}
div.graphDiv {
    height: ${plotHeight}px;
}
    </style>
    <script src="${webview.asWebviewUri(vscode.Uri.joinPath(Preview.extensionUri, 'dist', 'webview', 'plotly-cartesian.min.js'))}" defer></script>
    <script src="${webview.asWebviewUri(vscode.Uri.joinPath(Preview.extensionUri, 'dist', 'webview', 'webview-main.js'))}" defer></script>
</head>
<body>`;
            const htmlFooter = `</body>
</html>`;

            const lines: string[] = [];
            let scanDataCount = 0;

            for (const node of this.parseResult.nodes) {
                if (node.type === 'file') {
                    lines.push(`<h1 ${attributesForNode(node)}>${sanitizedString(node.value)}</h1>`);
                } else if (node.type === 'date') {
                    lines.push(`<p ${attributesForNode(node)}><em>Date</em>: ${sanitizedString(node.value)}</p>`);
                } else if (node.type === 'comment') {
                    lines.push(`<p ${attributesForNode(node)}><em>#</em> ${sanitizedString(node.value)}</p>`);
                } else if (node.type === 'mnemonicList') {
                    mnemonicLists[node.kind] = node.values.map(value => sanitizedString(value));
                } else if (node.type === 'nameList') {
                    nameLists[node.kind] = node.values.map(value => sanitizedString(value));
                } else if (node.type === 'scanHead') {
                    lines.push(`<h2 ${attributesForNode(node)}>Scan ${node.index}: <code>${sanitizedString(node.code)}</code></h2>`);
                } else if (node.type === 'valueList' || node.type === 'tableData') {
                    lines.push(`<div ${attributesForNode(node)}><div class="valueListDiv">`);

                    let values: ((string | null)[] | (number | null)[])[];
                    let keyIndex = -1;
                    let tableTitle: string;
                    let headers: string[] | undefined = undefined;

                    if (node.type === 'valueList') {
                        const headers = (headerType === 'Name') ? nameLists['motor'] : (headerType === 'Mnemonic') ? mnemonicLists['motor'] : undefined;
                        if (headers === undefined) {
                            values = [node.values];
                        } else {
                            if (node.values.length > 0 && (headers.length !== node.values.length)) {
                                lines.push('<p><em>The number of scan headers and data columns mismatched.</em></p>');
                                values = [node.values];
                            } else {
                                values = [headers, node.values];
                                keyIndex = 0;
                            }
                        }
                        tableTitle = 'Prescan Positions';
                    } else { // if (node.type === 'tableData') {
                        values = node.values;
                        keyIndex = node.keyIndex ?? -1;
                        tableTitle = sanitizedString(node.kind);
                        headers = node.headers;
                    }

                    lines.push(`<p>
<label>
<input type="checkbox" class="showValueListInput"${hideTable ? '' : ' checked'} />
${tableTitle}
</label>
</p>
<table class="valueListTable"${hideTable ? ' hidden' : ''}>`);
                    if (values.length === 0) {
                        // Do nothing if the data is empty.
                    } else if (columnsPerRow > 0) {
                        // Display the table in which values of the same kind are aligned in rows.
                        lines.push('<tbody>');
                        for (let row = 0; row < Math.ceil(values[0].length / columnsPerRow); row++) {
                            for (let col = 0; col < values.length; col++) {
                                const trOrTd = (col === keyIndex) ? 'th' : 'td';
                                const slicedValues = values[col].slice(row * columnsPerRow, Math.min((row + 1) * columnsPerRow, values[col].length));
                                lines.push('<tr>' + slicedValues.map(value => {
                                    if (typeof value === 'string') {
                                        return `<${trOrTd}>${sanitizedString(value)}</${trOrTd}>`;
                                    } else if (typeof value === 'number') {
                                        return `<${trOrTd} class="numeric">${value}</${trOrTd}>`;
                                    } else { // undefined or null
                                        return `<${trOrTd}></${trOrTd}>`;
                                    }
                                }).join('') + '</tr>');
                            }
                        }
                        lines.push('</tbody>');
                    } else {
                        // Display the table in which values of the same kind are aligned in a single column.
                        if (headers !== undefined && headers.length === values.length) {
                            lines.push('<thead>');
                            lines.push('<tr>' + headers.map((header) => `<th>${sanitizedString(header)}</th>`).join('') + '</tr>');
                            lines.push('</thead>');
                        }
                        lines.push('<tbody>');
                        for (let row = 0; row < values[0].length; row++) {
                            lines.push('<tr>' + values.map((value, col) =>
                                [col === keyIndex ? 'th' : 'td', value[row]]
                            ).map(([trOrTd, value]) => {
                                if (typeof value === 'string') {
                                    return `<${trOrTd}>${sanitizedString(value)}</${trOrTd}>`;
                                } else if (typeof value === 'number') {
                                    return `<${trOrTd} class="numeric">${value}</${trOrTd}>`;
                                } else { // undefined or null
                                    return `<${trOrTd}></${trOrTd}>`;
                                }
                            }).join('') + '</tr>');
                        }
                        lines.push('</tbody>');
                    }
                    lines.push(`</table></div></div>`);
                } else if (node.type === 'scanData') {
                    const data = node.data;
                    const headers = node.headers;
                    const hidePlot = scanDataCount++ >= maximumPlots;

                    let modes: { label: string, value: GraphMode }[];
                    if (node.subtype === 'serial') {
                        modes = [{ label: 'line', value: 'line-xy' }];
                        if (node.parameter?.macro === 'mesh') {
                            modes.push(
                                { label: 'heatmap', value: 'heatmap-mesh-scan' },
                                // { label: 'heatmap', value: 'heatmap-xyz' },
                                { label: 'contour', value: 'contour-xyz' },
                            );
                        } else if (node.parameter?.macro === 'fscan' && node.headers.findIndex(header => header === 'Epoch') > 1) {
                            // Enable 'heatmap' and 'contour' modes for 'fscan' with multiple motors.
                            // The number of motors can be inferred from the number of column names before 'Epoch'.
                            modes.push(
                                { label: 'heatmap', value: 'heatmap-xyz' },
                                { label: 'contour', value: 'contour-xyz' },
                            );
                        }
                    } else { // 'matrix-xy' | 'matrix-yx'
                        modes = [{ label: 'line', value: node.subtype === 'matrix-xy' ? 'line-y' : 'line-xy' }];
                        if (node.data.length > 1 && node.data[0].length > 1) {
                            modes.push(
                                { label: 'heatmap-2d', value: 'heatmap-grid' },
                                { label: 'contour-2d', value: 'contour-grid' },
                            );
                        }
                        if (node.data.length > 2 && node.data[0].length > 1) {
                            modes.push({ label: 'heatmap-xyz', value: 'heatmap-xyz' });
                            modes.push({ label: 'contour-xyz', value: 'contour-xyz' });
                        }
                    }

                    lines.push(`<div ${attributesForNode(node)}><div class="scanDataDiv">`);
                    if (data.length) {
                        lines.push(`<p>
<label>
<input type="checkbox" class="showPlotInput"${hidePlot ? '' : ' checked'} />
Plot
</label>
<span class="modeSpan"${modes.length <= 1 ? ' hidden' : ''}>
;
<label class="modeLabel">
mode: 
<select class="modeSelect">`);

                        lines.push(...modes.map(mode => `<option value="${mode.value}">${mode.label}</option>`));
                        lines.push(`</select>
</label>
</span>
<span class="axesSpan">`);

                        for (let i = 0; i < 3; i++) {
                            const lineSelectionAttr = node.defaultAxes?.line ?
                                ` data-line-selection="${node.defaultAxes.line[i]}"` :
                                '';
                            lines.push(`<span class="x${i} axisSpan">
;
<label class="x${i} dataLabel">
<span class="x${i} dataAxisNameSpan"><var>x</var><sub>${i}</sub></span>:
<select class="x${i} dataSelect"${lineSelectionAttr}>`);

                            ['[extra]', ...headers].forEach((header, j) => {
                                lines.push(`<option value="${j}">${sanitizedString(header)}</option>`);
                            });

                            lines.push(`</select>
</label>
<span class="x${i} logSpan"${i === 0 ? ' hidden' : ''}>
,
<label class="x${i} logLabel">
<input type="checkbox" class="x${i} logInput" />log
</label>
</span>
</span>`);
                        }
                        lines.push(`</span></p>`);
                        lines.push(`<div class="graphDiv"></div>`);
                    }
                    lines.push(`</div></div>`);
                } else if (node.type === 'unknown') {
                    if (this.parseResult.language !== SPEC_DATA_FILTER.language) {
                        lines.push(`<p ${attributesForNode(node)}><em>${sanitizedString(node.kind)}</em> ${sanitizedString(node.value)}</p>`);
                    }
                }
            }

            webview.options = { enableCommandUris: false, enableScripts: true };
            webview.html = htmlHeader + lines.join('\n') + htmlFooter;
        }
    }

    /**
     * Applies the Plotly template to the preview.
     * @param callback The callback to use when applying the template.
     */
    public applyPlotlyTemplate(callback: 'newPlot' | 'relayout') {
        const scope = this.configurationScope;
        const config = vscode.workspace.getConfiguration('spec-data.preview.plot', scope);
        const colorscale = config.get<string>('colorScale', 'RdBu');
        // const height = config.get<number>('height', 400);
        const userDataTemplate = config.get<{ [key in ColorThemeKindLabel]?: NonNullable<Template['data']> }>('template.data', {});
        const userLayoutTemplate = config.get<{ [key in ColorThemeKindLabel]?: NonNullable<Template['layout']> }>('template.layout', {});
        const additionalDataTemplate: NonNullable<Template['data']> = {
            heatmap: [{ colorscale }], contour: [{ colorscale }],
        };

        let colorLabel: ColorThemeKindLabel;
        switch (Preview.colorThemeKind) {
            case vscode.ColorThemeKind.Light:
                colorLabel = 'light';
                break;
            case vscode.ColorThemeKind.Dark:
                colorLabel = 'dark';
                break;
            case vscode.ColorThemeKind.HighContrast:
                colorLabel = 'highContrast';
                break;
            case vscode.ColorThemeKind.HighContrastLight:
                colorLabel = 'highContrastLight';
                break;
            default:
                // This case will not be hit. Return an empty template to satisfy the return type.
                return {};
        }

        // Shallow merge the default template and user template.
        const dataTemplate: NonNullable<Template['data']> =
            colorLabel in userDataTemplate ?
                { ...defaultDataTemplate[colorLabel], ...additionalDataTemplate, ...userDataTemplate[colorLabel] } :
                { ...defaultDataTemplate[colorLabel], ...additionalDataTemplate };

        const layoutTemplate: NonNullable<Template['layout']> =
            colorLabel in userLayoutTemplate ?
                { ...defaultLayoutTemplate[colorLabel], ...userLayoutTemplate[colorLabel] } :
                defaultLayoutTemplate[colorLabel];
        // { ...defaultLayoutTemplate[colorLabel], height, ...userLayoutTemplate[colorLabel] } :
        // { ...defaultLayoutTemplate[colorLabel], height };

        const template = { data: dataTemplate, layout: layoutTemplate };

        this.panel.webview.postMessage({
            type: 'setTemplate',
            template: template,
            callback: callback,
        } satisfies MessageToWebview);
    }

    /**
     * Scrolls the preview to the position corresponding to the specified line number in the source file.
     * @param line The line number in the source file.
     * @returns True if the scroll was successful, false otherwise.
     */
    public scrollToLine(line: number) {
        // Find the first node that includes the top visible line in the editor.
        // Note that not all nodes are expressed as HTML elements in the webview.
        const node = this.parseResult?.nodes?.find(node => {
            return (
                node.lineEnd >= line &&
                (node.type === 'file' || node.type === 'date' || node.type === 'comment' || node.type === 'scanHead' || node.type === 'valueList' || node.type === 'tableData' || node.type === 'scanData')
            );
        });
        if (node) {
            this.panel.webview.postMessage({
                type: 'scrollPreview',
                elementId: `l${node.lineStart}`,
            } satisfies MessageToWebview);
            return true;
        } else {
            return false;
        }
    }
}
