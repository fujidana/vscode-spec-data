import * as vscode from 'vscode';

import { SPEC_DATA_FILTER, type Node, ScanHeadNode, ScanParameter, ParseResultWOVersion } from '../parser';

/**
 * Parses spec-data content.
 */
export function parseSpecDataContent(text: string, token: vscode.CancellationToken): ParseResultWOVersion | undefined;
export function parseSpecDataContent(text: string, token?: undefined): ParseResultWOVersion;
export function parseSpecDataContent(text: string, token: vscode.CancellationToken | undefined): ParseResultWOVersion | undefined;
export function parseSpecDataContent(text: string, token?: vscode.CancellationToken): ParseResultWOVersion | undefined {
    const lines = text.split(/\n|\r\n/);
    const lineCount = lines.length;
    const language = SPEC_DATA_FILTER.language;

    const nodes: Node[] = [];
    const diagnostics: vscode.Diagnostic[] = [];
    const foldingRanges: vscode.FoldingRange[] = [];
    const documentSymbols: vscode.DocumentSymbol[] = [];

    // Parameters used for making folding ranges and document symbols.
    const scanLineRegex = /^(#S [0-9]+)\s+(\S.*)?$/;
    const otherLineRegex = /^(#[a-zA-Z][0-9]*)\s(\S.*)?$/;
    let prevEmptyLineNumber = -1;

    // Parameters used for making a syntax tree for webview.
    const fileRegex = /^(#F) (.*)$/;
    const dateRegex = /^(#D) (.*)$/;
    const commentRegex = /^(#C) (.*)$/;
    const listRegex = /^(?:#([OJojP])([0-9]+)) (.*)$/;
    const scanHeadRegex = /^(#S) ([0-9]+) {1,2}(.*)$/;
    const scanNumberRegex = /^(#N) ([0-9]+)$/;
    const scanDataRegex = /^(#L) (.*)$/;
    const unknownRegex = /^#(?:([a-zA-Z][0-9]*) (.*)|.*)$/;
    const emptyLineRegex = /^\s*$/;

    let prevNodeIndex = -1;
    let columnCountInHeader = -1;
    let columnCountInBody = -1;
    let prevScanHeadNode: ScanHeadNode | undefined;

    for (let lineNumber = 0; lineNumber < lineCount; lineNumber++) {
        if (token?.isCancellationRequested) { return undefined; }

        const line = lines[lineNumber];
        let matches: RegExpMatchArray | null;

        if (line.match(emptyLineRegex)) {
            if (lineNumber !== prevEmptyLineNumber + 1) {
                // Add a foloding range.
                foldingRanges.push(new vscode.FoldingRange(prevEmptyLineNumber + 1, lineNumber));

                // Add a document symbol (if pattern matches).
                const lineAtBlockStart = lines[prevEmptyLineNumber + 1];
                if ((matches = lineAtBlockStart.match(scanLineRegex)) || (matches = lineAtBlockStart.match(otherLineRegex))) {
                    const range = new vscode.Range(prevEmptyLineNumber + 1, 0, lineNumber, 0);
                    const selectedRange = new vscode.Range(prevEmptyLineNumber + 1, 0, prevEmptyLineNumber + 1, matches[0].length);
                    documentSymbols.push(new vscode.DocumentSymbol(matches[1], matches[2], vscode.SymbolKind.Key, range, selectedRange));
                }
            }
            prevEmptyLineNumber = lineNumber;
            prevScanHeadNode = undefined;
        } else if ((matches = line.match(fileRegex)) !== null) {
            nodes.push({ type: 'file', lineStart: lineNumber, lineEnd: lineNumber, value: matches[2] });
        } else if ((matches = line.match(dateRegex)) !== null) {
            nodes.push({ type: 'date', lineStart: lineNumber, lineEnd: lineNumber, value: matches[2] });
        } else if ((matches = line.match(commentRegex)) !== null) {
            nodes.push({ type: 'comment', lineStart: lineNumber, lineEnd: lineNumber, value: matches[2] });
        } else if ((matches = line.match(listRegex)) !== null) {
            const typeHint = matches[1] === 'P' ? {
                listType: 'valueList',
                kind: 'motor',
                separator: ' '
            } as const : matches[1] === matches[1].toLowerCase() ? {
                listType: 'mnemonicList',
                kind: matches[1].toLowerCase() === 'o' ? 'motor' : 'counter',
                separator: ' '
            } as const : {
                listType: 'nameList',
                kind: matches[1].toLowerCase() === 'o' ? 'motor' : 'counter',
                separator: '  '
            } as const;

            const listIndex = parseInt(matches[2]);
            const prevNode = nodes.length > 0 ? nodes[nodes.length - 1] : undefined;
            const values = matches[3].trimEnd().split(typeHint.separator);

            if (prevNode && prevNode.type === typeHint.listType && prevNode.kind === typeHint.kind) {
                if (prevNodeIndex !== listIndex - 1) {
                    diagnostics.push(new vscode.Diagnostic(
                        new vscode.Range(lineNumber, 0, lineNumber, 2 + matches[2].length),
                        vscode.l10n.t('Index is not consecutive.', matches[1]),
                        vscode.DiagnosticSeverity.Warning,
                    ));
                }
                if (prevNode.type === 'valueList') {
                    prevNode.values.push(...values.map(value => parseFloat(value)));
                } else {
                    prevNode.values.push(...values);
                }
                prevNode.lineEnd = lineNumber;
                prevNodeIndex = listIndex;
            } else {
                if (listIndex !== 0) {
                    diagnostics.push(new vscode.Diagnostic(
                        new vscode.Range(lineNumber, 0, lineNumber, 2 + matches[2].length),
                        vscode.l10n.t('Index is not starting with 0.'),
                        vscode.DiagnosticSeverity.Warning,
                    ));
                }
                if (typeHint.listType === 'valueList') {
                    nodes.push({ type: typeHint.listType, lineStart: lineNumber, lineEnd: lineNumber, kind: typeHint.kind, values: values.map(value => parseFloat(value)) });
                } else {
                    nodes.push({ type: typeHint.listType, lineStart: lineNumber, lineEnd: lineNumber, kind: typeHint.kind, values: values });
                }
                prevNodeIndex = listIndex; // normally 0.
            }
        } else if ((matches = line.match(scanHeadRegex)) !== null) {
            const node = { type: 'scanHead' as const, lineStart: lineNumber, lineEnd: lineNumber, index: parseInt(matches[2]), code: matches[3] };
            nodes.push(node);
            prevScanHeadNode = node;
        } else if ((matches = line.match(scanNumberRegex)) !== null) {
            columnCountInHeader = parseInt(matches[2]);
        } else if ((matches = line.match(scanDataRegex)) !== null) {
            // The separator between motors and counters are 4 whitespaces (in old spec version only?).
            // The separator between respective motors and counters are 2 whitespaces.
            // const headers = matches[2].split('    ', 2).map(a => a.split('  ')).reduce((a, b) => a.concat(b));
            const headers = matches[2].trim().split(/ {2,}|\t/);
            if (columnCountInHeader === -1) {
                // for lazy format in which "#N" line does not exit.
                columnCountInHeader = headers.length;
            } else if (headers.length !== columnCountInHeader) {
                // In case the number of items in "#L" line is different from the value  "#N" line.
                diagnostics.push(new vscode.Diagnostic(
                    new vscode.Range(lineNumber, 0, lineNumber, line.length),
                    vscode.l10n.t('Column count in this line ({0}) does not match the value in the preceding "#N" line.', headers.length),
                    vscode.DiagnosticSeverity.Warning,
                ));
            }
            const lineStart = lineNumber;

            // Read the rest of lines until the next empty line, unknown line, or EOF,
            // and make a two-dimensional array of numeric data.
            const data0: number[][] = [];
            for (; lineNumber + 1 < lineCount; lineNumber++) {
                const blockline = lines[lineNumber + 1];
                if (blockline.match(unknownRegex) || blockline.match(emptyLineRegex)) {
                    break;
                }
                // The separator between motors and counters are 2 whitespaces.
                // The separator between respective motors and counters are 1 whitespace.
                // const rows = blockline.split('  ', 2).map(a => a.split(' ')).reduce((a, b) => a.concat(b));
                const rows = blockline.trim().split(/ {1,}|\t/);
                if (columnCountInBody === -1) {
                    // In case the first line of the scan body, compare the line number of the header part (#L).
                    // This mismatch can happen owing to spec's bug around `roisetup` and `disable` commands.
                    // So in this case, just show a message and do not stop parsing.
                    if (rows.length !== headers.length) {
                        diagnostics.push(new vscode.Diagnostic(
                            new vscode.Range(lineNumber + 1, 0, lineNumber + 1, blockline.length),
                            vscode.l10n.t('Column count in this line ({0}) does not match that in the preceding "#L" line.', rows.length),
                            vscode.DiagnosticSeverity.Warning,
                        ));
                    }
                    columnCountInBody = rows.length;
                } else if (rows.length !== columnCountInBody) {
                    // In case the second or any later lines, compare with the first line.
                    diagnostics.push(new vscode.Diagnostic(
                        new vscode.Range(lineNumber + 1, 0, lineNumber + 1, blockline.length),
                        vscode.l10n.t('Column count in this line ({0}) does not match that of the preceding data array.', rows.length),
                    ));
                    return { language, nodes: undefined, diagnostics };
                }
                data0.push(rows.map(item => parseFloat(item)));
            }
            // Transpose the two-dimensional data array.
            const data = data0.length > 0 ? data0[0].map((_, colIndex) => data0.map(row => row[colIndex])) : data0;

            const parameter = prevScanHeadNode ? _parseSpecScanParameter(prevScanHeadNode.code) : undefined;

            // Add the scan data to the nodes.
            nodes.push({ type: 'scanData', subtype: 'serial', lineStart: lineStart, lineEnd: lineNumber, headers, data, parameter });
            columnCountInHeader = -1;
            columnCountInBody = -1;
        } else if ((matches = line.match(unknownRegex)) !== null) {
            nodes.push({ type: 'unknown', lineStart: lineNumber, lineEnd: lineNumber, kind: matches[1], value: matches[2] });
        }
    }
    // return nodes.length !== 0 ? nodes : undefined;
    return { language, nodes, diagnostics, foldingRanges, documentSymbols };

    function _parseSpecScanParameter(code: string): ScanParameter | undefined {
        let matches: RegExpMatchArray | null;
        if ((matches = code.match(/^\s*(mesh)\s+(\S+)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+)\s+(\S+)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+)\s+(\d+(?:\.\d+)?)(?=\s|$)/)) !== null) {
            return {
                macro: matches[1] as 'mesh',
                motor0: matches[2],
                start0: parseFloat(matches[3]),
                finish0: parseFloat(matches[4]),
                interval0: parseInt(matches[5]),
                motor1: matches[6],
                start1: parseFloat(matches[7]),
                finish1: parseFloat(matches[8]),
                interval1: parseInt(matches[9]),
                time: parseFloat(matches[10]),
            };
        } else if ((matches = code.match(/\s*(fscan)\s+(.+)\s+(\d+(?:\.\d+)?|\S+)$/)) !== null) {
            return {
                macro: matches[1] as 'fscan',
                file: matches[2],
                time: matches[3],
            };
        }
    }
}