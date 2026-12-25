import * as vscode from 'vscode';

import type { RawParseResult, Node } from '../parser';

/**
 * Parse the text content of a DPPMCA file.
 * @param text Text content.
 * @param token A cancellation token.
 * @returns The result of parsing. If cancelled, return `undefined`.
 */
export function parseDppmcaContent(text: string, token: vscode.CancellationToken): RawParseResult | undefined;
export function parseDppmcaContent(text: string, token?: undefined): RawParseResult;
export function parseDppmcaContent(text: string, token: vscode.CancellationToken | undefined): RawParseResult | undefined;
export function parseDppmcaContent(text: string, token?: vscode.CancellationToken): RawParseResult | undefined {
    const lines = text.split(/\r\n|\n/);
    const lineCount = lines.length;

    const foldingRanges: vscode.FoldingRange[] = [];
    const documentSymbols: vscode.DocumentSymbol[] = [];
    const nodes: Node[] = [];
    const diagnostics: vscode.Diagnostic[] = [];
    let prevHeader: { name: string, range: vscode.Range, entries: string[] } | undefined;

    const headerRegexp = /^<<([a-zA-Z0-9_ ]*?)(\bEND)?>>$/;

    for (let lineNumber = 0; lineNumber < lineCount; lineNumber++) {
        if (token?.isCancellationRequested) { return undefined; }

        const line = lines[lineNumber];

        const matches = line.match(headerRegexp);
        if (matches !== null) {
            if (prevHeader) {
                // If there's a previous header, we need to close it.
                const prevSectionEndLine = matches[2] ? lineNumber : lineNumber - 1;
                foldingRanges.push(new vscode.FoldingRange(prevHeader.range.start.line, prevSectionEndLine));
                const range = new vscode.Range(prevHeader.range.start, new vscode.Position(prevSectionEndLine, lines[prevSectionEndLine].length));
                documentSymbols.push(new vscode.DocumentSymbol(prevHeader.name, '', vscode.SymbolKind.Object, range, prevHeader.range));
                if (prevHeader.name === 'DATA') {
                    nodes.push({
                        type: 'scanData',
                        subtype: 'serial',
                        lineStart: prevHeader.range.start.line,
                        lineEnd: lineNumber,
                        headers: ['count'],
                        data: [prevHeader.entries.map(line => parseInt(line))],
                    });
                } else if (
                    prevHeader.name === 'PMCA SPECTRUM' ||
                    prevHeader.name === 'CALIBRATION' ||
                    prevHeader.name === 'ROI' ||
                    prevHeader.name === 'DPP STATUS'
                ) {
                    let entries2d: number[][] | string[][];
                    let keyIndex = -1;
                    let entryOffset = 1;
                    let headers: string[] | undefined = undefined;
                    if (prevHeader.name === 'PMCA SPECTRUM') {
                        entries2d = prevHeader.entries.map(line => splitOnce(line, /\s*-\s*/));
                        keyIndex = 0;
                    } else if (prevHeader.name === 'CALIBRATION') {
                        if (prevHeader.entries.length > 0 && /^LABEL\s*-\s*Channel$/.test(prevHeader.entries[0])) {
                            entries2d = prevHeader.entries.slice(1).map(line => line.split(/\s+/).map(value => Number(value)));
                            headers = ['LABEL', 'Channel'];
                            entryOffset += 1;
                        } else {
                            entries2d = prevHeader.entries.map(line => line.split(/\s+/).map(value => Number(value)));
                        }
                    } else if (prevHeader.name === 'ROI') {
                        entries2d = prevHeader.entries.map(line => line.split(/\s+/).map(value => Number(value)));
                    } else { // if (prevHeader.name === 'DPP STATUS') {
                        entries2d = prevHeader.entries.map(line => splitOnce(line, /:\s*/));
                        keyIndex = 0;
                    }
                    const entryIndex = entries2d.findIndex(items => items.length !== 2);
                    if (entryIndex !== -1) {
                        const message = vscode.l10n.t('Expected two items per line in {0} block.', prevHeader.name);
                        const linneIndex = prevHeader.range.start.line + entryIndex + entryOffset;
                        const range = new vscode.Range(linneIndex, 0, linneIndex, prevHeader.entries[entryIndex].length);
                        diagnostics.push(new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Warning));
                        continue;
                    }
                    nodes.push({
                        type: 'table',
                        kind: prevHeader.name,
                        lineStart: prevHeader.range.start.line,
                        lineEnd: lineNumber,
                        keyIndex: keyIndex,
                        values: transposeMatrix(entries2d),
                        headers: headers,
                    });
                } else if (prevHeader.name === 'DP5 CONFIGURATION') {
                    const entries2d: [string, string, string][] = [];
                    for (let i = 0; i < prevHeader.entries.length; i++) {
                        const line = prevHeader.entries[i];
                        const matches2 = line.match(/^(\w+)=([-+a-zA-Z0-9.?]+);\s+(.*)$/);
                        if (matches2 === null) {
                            const message = vscode.l10n.t('Expected a line that conforms to the format like "KEY=VALUE; DESCRIPTION" in {0} block.', prevHeader.name);
                            const lineIndex = prevHeader.range.start.line + i + 1;
                            const range = new vscode.Range(lineIndex, 0, lineIndex, line.length);
                            diagnostics.push(new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Warning));
                            continue;
                        }
                        entries2d.push([matches2[1], matches2[2], matches2[3]]);

                    }
                    nodes.push({
                        type: 'table',
                        kind: prevHeader.name,
                        lineStart: prevHeader.range.start.line,
                        lineEnd: lineNumber,
                        keyIndex: 0,
                        values: transposeMatrix(entries2d),
                    });
                } else {
                    const message = vscode.l10n.t('Unsupported block name: {0}.', prevHeader.name);
                    diagnostics.push(new vscode.Diagnostic(prevHeader.range, message, vscode.DiagnosticSeverity.Warning));
                    nodes.push({
                        type: 'comment',
                        lineStart: prevHeader.range.start.line,
                        lineEnd: lineNumber,
                        value: prevHeader.name,
                    });

                }
            }
            if (matches[2]) {
                prevHeader = undefined;
            } else {
                prevHeader = { name: matches[1], range: new vscode.Range(lineNumber, 0, lineNumber, line.length), entries: [] };
            }
        } else if (prevHeader) {
            prevHeader.entries.push(line);
        }
    }
    return { nodes, diagnostics, foldingRanges, documentSymbols };
}

/**
 * Splits a string into two parts at the first occurrence of a separator.
 * @param text The string to split.
 * @param separator The regular expression to use as the separator.
 * @returns An array containing the two parts of the string, or an array containing the original string if the separator is not found.
 */
function splitOnce(text: string, separator: RegExp): [string, string] | [string] {
    const match = text.match(separator);
    if (match === null) {
        return [text];
    }
    const matchIndex = match.index ?? text.indexOf(match[0]);
    return [text.slice(0, matchIndex), text.slice(matchIndex + match[0].length)];
}

/**
 * Transposes a 2D array (matrix).
 * @param array2d The 2D array to transpose. Each inner array must have the same length.
 * @returns The transposed 2D array.
 * @param array2d 
 */
function transposeMatrix(array2d: number[][] | string[][]): (number[] | string[])[];
function transposeMatrix<T>(array2d: T[][]): T[][];
function transposeMatrix<T>(array2d: T[][]): T[][] {
    return array2d.length > 0
        ? array2d[0].map((_, col) => array2d.map(row => row[col]))
        : array2d;
}
