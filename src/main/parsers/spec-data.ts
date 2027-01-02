import * as vscode from 'vscode';

import { transposeMatrix, validate2DArraySize } from './util';
import type { RawParseResult, Node, ScanHeadNode, SpecScanCommand, DefaultAxes } from '../parser';

/**
 * Parses spec-data content.
 * @param text The text content of the spec-data file.
 * @returns The result of parsing.
 */
export function parseSpecDataContent(text: string): RawParseResult {
    const lines = text.split(/\r?\n/);
    const lineCount = lines.length;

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
    const unclassifiedRegex = /^#(?:([a-zA-Z][0-9]*) (.*)|.*)$/;
    const emptyLineRegex = /^\s*$/;

    let prevNodeIndex = -1;
    let columnCountInHeader = -1;
    let prevScanHeadNode: ScanHeadNode | undefined;

    for (let lineNumber = 0; lineNumber < lineCount; lineNumber++) {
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
            nodes.push({ type: 'comment', lineStart: lineNumber, lineEnd: lineNumber, value: matches[2], raw: line });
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
            const command = parseSpecScanCommand(matches[3]);
            const node: ScanHeadNode = { type: 'scanHead', lineStart: lineNumber, lineEnd: lineNumber, index: parseInt(matches[2]), command };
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
            const data0: (number | null)[][] = [];
            for (; lineNumber + 1 < lineCount; lineNumber++) {
                const blockline = lines[lineNumber + 1];
                if (blockline.match(unclassifiedRegex) || blockline.match(emptyLineRegex)) {
                    break;
                }
                // The separator between motors and counters are 2 whitespaces.
                // The separator between respective motors and counters are 1 whitespace.
                // const rows = blockline.split('  ', 2).map(a => a.split(' ')).reduce((a, b) => a.concat(b));
                const rows = blockline.trim().split(/ {1,}|\t/);
                data0.push(rows.map(item => parseFloat(item)));
            }
            diagnostics.push(...validate2DArraySize(data0, headers.length, null, lineStart + 1, lines));
            // Transpose the two-dimensional data array.
            const data = transposeMatrix(data0);

            let defaultAxes: DefaultAxes | undefined;
            const command = prevScanHeadNode?.command;
            if (command) {
                if (command.macro === 'mesh') {
                    defaultAxes = { mode: 'heatmap-xyz', xyz: [0, 1, data.length - 1] };
                } else if (command.macro === 'fscan' && headers.findIndex(header => header === 'Epoch') > 1) {
                    defaultAxes = { mode: 'heatmap-xyz', xyz: [0, 1, data.length - 1] };
                }
            }

            // Add the scan data to the nodes.
            nodes.push({ type: 'scanData', subtype: 'serial-xyz', lineStart: lineStart, lineEnd: lineNumber, headers, data, defaultAxes });
            columnCountInHeader = -1;
        } else if ((matches = line.match(unclassifiedRegex)) !== null) {
            nodes.push({ type: 'unclassified', lineStart: lineNumber, lineEnd: lineNumber, kind: matches[1], value: matches[2] });
        }
    }
    // return nodes.length !== 0 ? nodes : undefined;
    return { nodes, diagnostics, foldingRanges, documentSymbols };
}

/**
 * Parse a spec scan command string like the following examples:
 * - `ascan  hbth 0.999999 -1  60 0.1`
 * - `a2scan  mr1x 2.4765 -1.5235  mr2x 0.3045 4.3045  40 0.1`
 * - `mesh nx 82.6 90.6 16 nz 123.62 131.62 16  0.2`
 */
export function parseSpecScanCommand(code: string): SpecScanCommand {
    const items = code.trim().split(/\s+/);
    if (items.length === 0) {
        return { macro: 'unknown', raw: code };
    } else if (/^[ad]\d?scan/.test(items[0])) {
        if (items.length < 6) {
            return { macro: 'unknown', raw: code };
        }
        else if ((items.length - 3) % 3 !== 0) {
            return { macro: 'unknown', raw: code };
        }

        const n = (items.length - 3) / 3;
        const axes: { motor: string, start: number, finish: number }[] = [];
        for (let i = 0; i < n; i++) {
            const start = Number(items[i * 3 + 2]);
            const finish = Number(items[i * 3 + 3]);
            if (!Number.isFinite(start) || !Number.isFinite(finish)) {
                return { macro: 'unknown', raw: code };
            }
            axes.push({ motor: items[i * 3 + 1], start, finish });
        }
        const interval = Number(items[items.length - 2]);
        const time = Number(items[items.length - 1]);
        if (!Number.isFinite(interval) || !Number.isFinite(time)) {
            return { macro: 'unknown', raw: code };
        }
        return { macro: 'ascan', raw: code, axes, interval, time };
    } else if (/^d?.?mesh/.test(items[0])) {
        if (items.length !== 10) {
            return { macro: 'unknown', raw: code };
        }
        const param: Extract<SpecScanCommand, { macro: 'mesh' }> = {
            macro: 'mesh',
            raw: code,
            axes: [
                { motor: items[1], start: Number(items[2]), finish: Number(items[3]), interval: Number(items[4]) },
                { motor: items[5], start: Number(items[6]), finish: Number(items[7]), interval: Number(items[8]) },
            ],
            time: Number(items[9]),
        };
        if ([param.axes[0].start, param.axes[0].finish, param.axes[0].interval, param.axes[1].start, param.axes[1].finish, param.axes[1].interval, param.time].some(value => !Number.isFinite(value))) {
            return { macro: 'unknown', raw: code };
        }
        return param;
    } else if (/^fscan/.test(items[0])) {
        if (items.length < 3) {
            return { macro: 'unknown', raw: code };
        }
        const maybeTime = Number(items.slice(2).join(' '));
        const numberOrMessage = Number.isFinite(maybeTime) ? maybeTime : items.slice(2).join(' ');
        return {
            macro: 'fscan',
            raw: code,
            file: items[1],
            time: numberOrMessage,
        };
    } else {
        return { macro: 'unknown', raw: code };
    }
}
