import * as vscode from 'vscode';

import { DPPMCA_FILTER, type Node, ParseResultWOVersion } from '../parser';

/**
 * Parses a DppMCA spectra data file
 * @param text Text content.
 * @param token A cancellation token.
 * @returns The result of parsing. If cancelled, return `undefined`.
 */
export function parseDppmcaContent(text: string, token: vscode.CancellationToken): ParseResultWOVersion | undefined;
export function parseDppmcaContent(text: string, token?: undefined): ParseResultWOVersion;
export function parseDppmcaContent(text: string, token: vscode.CancellationToken | undefined): ParseResultWOVersion | undefined;
export function parseDppmcaContent(text: string, token?: vscode.CancellationToken): ParseResultWOVersion | undefined {
    const lines = text.split(/\r\n|\n/);
    const lineCount = lines.length;

    const foldingRanges: vscode.FoldingRange[] = [];
    const documentSymbols: vscode.DocumentSymbol[] = [];
    const nodes: Node[] = [];
    const diagnostics: vscode.Diagnostic[] = [];
    let prevHeader: { name: string, range: vscode.Range, items: string[] } | undefined;

    const headerRegexp = /^<<([a-zA-Z0-9_ ]+)>>$/;

    for (let lineNumber = 0; lineNumber < lineCount; lineNumber++) {
        if (token?.isCancellationRequested) { return undefined; }

        const line = lines[lineNumber];

        let matches: RegExpMatchArray | null;
        if (matches = line.match(headerRegexp)) {
            if (prevHeader) {
                if (matches[1].endsWith('END')) {
                    foldingRanges.push(new vscode.FoldingRange(prevHeader.range.start.line, lineNumber));

                    const range = new vscode.Range(prevHeader.range.start, new vscode.Position(lineNumber, line.length));
                    documentSymbols.push(new vscode.DocumentSymbol(prevHeader.name, '', vscode.SymbolKind.Object, range, prevHeader.range));
                } else {
                    foldingRanges.push(new vscode.FoldingRange(prevHeader.range.start.line, lineNumber - 1));

                    const range = new vscode.Range(prevHeader.range.start, new vscode.Position(lineNumber - 1, lines[lineNumber - 1].length));
                    documentSymbols.push(new vscode.DocumentSymbol(prevHeader.name, '', vscode.SymbolKind.Object, range, prevHeader.range));
                }
                if (prevHeader.name === 'DATA') {
                    const data = [prevHeader.items.map(line => parseInt(line))];
                    nodes.push({ type: 'scanData', subtype: 'serial', lineStart: prevHeader.range.start.line, lineEnd: lineNumber, headers: ['count'], data });
                }
            }
            if (matches[1].endsWith('END')) {
                prevHeader = undefined;
            } else {
                prevHeader = { name: matches[1], range: new vscode.Range(lineNumber, 0, lineNumber, line.length), items: [] };
            }
        } else if (prevHeader) {
            prevHeader.items.push(line);
        }
    }
    return { language: DPPMCA_FILTER.language, nodes, diagnostics, foldingRanges, documentSymbols };
}
