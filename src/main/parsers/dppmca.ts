import * as vscode from 'vscode';

import { validate2DArraySize, transposeMatrix } from './util';
import type { RawParseResult, Node } from '../parser';

/**
 * Parse the text content of a DPPMCA file.
 * @param text Text content.
 * @returns The result of parsing.
 */
export function parseDppmcaContent(text: string): RawParseResult {

    const lines = text.split(/\r?\n/);
    const lineCount = lines.length;

    const foldingRanges: vscode.FoldingRange[] = [];
    const documentSymbols: vscode.DocumentSymbol[] = [];
    const nodes: Node[] = [];
    const diagnostics: vscode.Diagnostic[] = [];

    type Header = { name: string, range: vscode.Range, entries: string[] };
    type HeaderMatch = { name: string, isEnd: boolean };

    /**
     * Parses a line to determine if it is a header line.
     * @param line The line to parse.
     * @returns An object containing the header name and whether it is an END block, or null if the line is not a header.
     */
    const parseHeaderLine = (line: string): HeaderMatch | null => {
        const match = line.match(/^<<([A-Z0-9_ ]*?)(\s+END)?>>$/);
        if (match === null) {
            return null;
        } else if (line === '<<END>>') {
            return { name: '', isEnd: true };
        } else {
            return { name: match[1].trim(), isEnd: Boolean(match[2]) };
        }
    };

    const closePrevBlock = (header: Header, lineNumber: number): Node | undefined => {
        const range = new vscode.Range(header.range.start, new vscode.Position(lineNumber, lines[lineNumber].length));
        foldingRanges.push(new vscode.FoldingRange(header.range.start.line, lineNumber));
        documentSymbols.push(new vscode.DocumentSymbol(header.name, '', vscode.SymbolKind.Object, range, header.range));

        if (header.name === 'DATA') {
            const array2d: (number | null)[][] = header.entries.map(line => line.split(/\s+/).map(value => parseInt(value, 10)));
            diagnostics.push(...validate2DArraySize(array2d, 1, null, header.range.start.line + 1, lines));
            const node: Node = {
                type: 'scanData',
                subtype: 'serial',
                lineStart: header.range.start.line,
                lineEnd: lineNumber,
                headers: ['count'],
                data: transposeMatrix<number>(array2d),
            };
            nodes.push(node);
            return node;
        } else if (
            header.name === 'PMCA SPECTRUM' ||
            header.name === 'CALIBRATION' ||
            header.name === 'ROI' ||
            header.name === 'DPP STATUS'
        ) {
            let array2d: (number | null)[][] | (string | null)[][];
            let keyIndex = -1;
            let headers: string[] | undefined = undefined;
            if (header.name === 'PMCA SPECTRUM') {
                array2d = header.entries.map(line => splitOnce(line, /\s*-\s*/));
                diagnostics.push(...validate2DArraySize(array2d, 2, null, header.range.start.line + 1, lines));
                keyIndex = 0;
            } else if (header.name === 'CALIBRATION') {
                let entryOffset = 1;
                if (header.entries.length > 0 && /^LABEL\s*-\s*Channel$/.test(header.entries[0])) {
                    array2d = header.entries.slice(1).map(line => line.split(/\s+/).map(value => parseFloat(value)));
                    headers = ['LABEL', 'Channel'];
                    entryOffset += 1;
                } else {
                    array2d = header.entries.map(line => line.split(/\s+/).map(value => parseFloat(value)));
                }
                diagnostics.push(...validate2DArraySize(array2d, 2, null, header.range.start.line + entryOffset, lines));
            } else if (header.name === 'ROI') {
                array2d = header.entries.map(line => line.split(/\s+/).map(value => parseInt(value, 10)));
                diagnostics.push(...validate2DArraySize(array2d, 2, null, header.range.start.line + 1, lines));
            } else { // if (header.name === 'DPP STATUS') {
                array2d = header.entries.map(line => splitOnce(line, /:\s*/));
                diagnostics.push(...validate2DArraySize(array2d, 2, null, header.range.start.line + 1, lines));
                keyIndex = 0;
            }
            const node: Node = {
                type: 'tableData',
                kind: header.name,
                lineStart: header.range.start.line,
                lineEnd: lineNumber,
                keyIndex: keyIndex,
                values: transposeMatrix<number, string>(array2d),
                headers: headers,
            };
            nodes.push(node);
            return node;
        } else if (header.name === 'DP5 CONFIGURATION') {
            const array2d: [string, string, string][] = [];
            for (let i = 0; i < header.entries.length; i++) {
                const line = header.entries[i];
                const matches2 = line.match(/^(\w+)=([-+a-zA-Z0-9.?]+);\s+(.*)$/);
                if (matches2 === null) {
                    const message = vscode.l10n.t('Expected a line that conforms to the format like "KEY=VALUE; DESCRIPTION" in {0} block.', header.name);
                    const lineIndex = header.range.start.line + i + 1;
                    const range = new vscode.Range(lineIndex, 0, lineIndex, line.length);
                    diagnostics.push(new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Warning));
                    continue;
                }
                array2d.push([matches2[1], matches2[2], matches2[3]]);
            }
            const node: Node = {
                type: 'tableData',
                kind: header.name,
                lineStart: header.range.start.line,
                lineEnd: lineNumber,
                keyIndex: 0,
                values: transposeMatrix(array2d),
            };
            nodes.push(node);
            return node;
        } else {
            const message = vscode.l10n.t('Unsupported block name: {0}.', header.name);
            diagnostics.push(new vscode.Diagnostic(header.range, message, vscode.DiagnosticSeverity.Warning));
            const node: Node = {
                type: 'unclassified',
                lineStart: header.range.start.line,
                lineEnd: lineNumber,
                kind: header.name,
                value: '', // header.entries.join('\n'),
            };
            nodes.push(node);
            return node;
        }
    };

    let prevHeader: Header | undefined = undefined;

    for (let lineNumber = 0; lineNumber < lineCount; lineNumber++) {
        const line = lines[lineNumber];

        const headerMatch = parseHeaderLine(line);
        if (headerMatch !== null) {
            if (prevHeader !== undefined) {
                // If there's a previous header, we need to close it.
                const prevBlockEndLine = headerMatch.isEnd ? lineNumber : lineNumber - 1;
                closePrevBlock(prevHeader, prevBlockEndLine);
            }

            if (headerMatch.isEnd) {
                if (prevHeader === undefined || headerMatch.name !== '' && headerMatch.name !== prevHeader.name) {
                    const message = vscode.l10n.t('Mismatched with opening block name: {0}.', headerMatch.name);
                    const range = new vscode.Range(lineNumber, 0, lineNumber, line.length);
                    diagnostics.push(new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Warning));
                }
                prevHeader = undefined;
            } else {
                const range = new vscode.Range(lineNumber, 0, lineNumber, line.length);
                prevHeader = { name: headerMatch.name, range: range, entries: [] };
            }
        } else {
            if (prevHeader && !(lineNumber === lineCount - 1 && line.trim() === '')) {
                prevHeader.entries.push(line);
            }
        }
    }

    if (prevHeader) {
        // If there's an unclosed block, close it.
        const message = vscode.l10n.t('Unclosed block: {0}.', prevHeader.name);
        diagnostics.push(new vscode.Diagnostic(prevHeader.range, message, vscode.DiagnosticSeverity.Warning));
        closePrevBlock(prevHeader, lineCount - 1);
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
