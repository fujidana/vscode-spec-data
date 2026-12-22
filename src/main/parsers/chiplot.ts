import * as vscode from 'vscode';

import { CHIPLOT_FILTER, type Node, ParseResultWOVersion } from '../parser';

/**
 * Parse a Chiplot data file.
 * A chiplot file is made of:
 * 
 * - 1st line: title
 * - 2nd line: x-axis
 * - 3rd line: y-axis
 * - 4th line: number of data rows
 * - following lines: data
 * 
 * The separator at 4th line and data rows is one or more spaces or a comma.
 * @param text Text content.
 * @param token A cancellation token.
 * @returns The result of parsing. If cancelled, return `undefined`.
 */
export function parseChiplotContent(text: string, token: vscode.CancellationToken): ParseResultWOVersion | undefined;
export function parseChiplotContent(text: string, token?: undefined): ParseResultWOVersion;
export function parseChiplotContent(text: string, token: vscode.CancellationToken | undefined): ParseResultWOVersion | undefined;
export function parseChiplotContent(text: string, token?: vscode.CancellationToken): ParseResultWOVersion | undefined {
    if (token?.isCancellationRequested) { return undefined; }

    const lines = text.split(/\n|\r\n/);
    const lineCount = lines.length;
    const language = CHIPLOT_FILTER.language;

    const diagnostics: vscode.Diagnostic[] = [];

    if (lineCount < 6) {
        diagnostics.push(new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 0),
            vscode.l10n.t('Too few lines.'),
        ));
        return { language, nodes: undefined, diagnostics };
    }

    let rowCount = 0;
    let rowCountRange: vscode.Range;
    const title = lines[0].trim();
    const headers = [lines[1], lines[2]].map(line => line.trim().split(/\s*,\s*|\s{2,}/)).flat();
    const matches = lines[3].match(/^(\s*)(\S+)(?=\s+|$)/);
    if (!matches) {
        rowCountRange = new vscode.Range(3, 0, 3, lines[3].length);
        diagnostics.push(new vscode.Diagnostic(
            rowCountRange,
            vscode.l10n.t('Data row count is not found.'),
            vscode.DiagnosticSeverity.Warning,
        ));
        rowCount = -2;
    } else {
        rowCountRange = new vscode.Range(3, matches[1].length, 3, matches[1].length + matches[2].length);
        const rowCount2 = Number(matches[2]);
        if (isNaN(rowCount2) || rowCount2 < 1 || rowCount2 - Math.floor(rowCount2) !== 0) {
            diagnostics.push(new vscode.Diagnostic(
                rowCountRange,
                vscode.l10n.t('Invalid data row count.'),
                vscode.DiagnosticSeverity.Warning,
            ));
            rowCount = -1;
        } else {
            rowCount = rowCount2;
        }
    }

    // const emptyLineRegex = /^\s*$/;
    const separatorRegex = /\s*,\s*|\s+/;
    const parseLine = (line: string) => {
        return line.trim().split(separatorRegex).map(
            cell => parseFloat(cell)
        );
    };

    // Read the first line of data and check the number of columns.
    let lineNumber = 4;
    let line = lines[lineNumber];
    let cells = parseLine(line);
    if (cells.length < 2) {
        diagnostics.push(new vscode.Diagnostic(
            new vscode.Range(lineNumber, 0, lineNumber, line.length),
            vscode.l10n.t('Too few columns.'),
            vscode.DiagnosticSeverity.Error,
        ));
        return { language, nodes: undefined, diagnostics };
    }
    const columnCount = cells.length;
    const data: number[][] = [];
    data.push(cells);

    // Read the rest of lines and check the number of columns.
    for (lineNumber = 5; lineNumber < lineCount; lineNumber++) {
        line = lines[lineNumber];
        if (line.length === 0) {
            break;
        }
        cells = parseLine(line);

        if (cells.length !== columnCount) {
            diagnostics.push(new vscode.Diagnostic(
                new vscode.Range(lineNumber, 0, lineNumber, line.length),
                vscode.l10n.t('Expected {0} columns but found {1}.', columnCount, cells.length),
                vscode.DiagnosticSeverity.Warning,
            ));
            while (cells.length < columnCount) {
                cells.push(NaN);
            }
            cells.length = columnCount;
        }
        data.push(cells);
    }

    if (rowCount > 0 && data.length !== rowCount) {
        diagnostics.push(new vscode.Diagnostic(
            rowCountRange,
            vscode.l10n.t('Value not equal to number of rows in the following data block ({0}).', data.length),
            vscode.DiagnosticSeverity.Warning,
        ));
    }

    // transpose the two-dimensional data array
    const data2 = data[0].map((_, colIndex) => data.map(row => row[colIndex]));

    // adjust the number of headers (axis labels) to that of data columns
    let headers2;
    if (headers.length < columnCount) {
        headers2 = headers;
        for (let index = headers.length; index < columnCount; index++) {
            headers2.push(`[column ${index.toString()}]`);
        }
    } else {
        headers2 = headers.slice(0, columnCount);
    }

    const nodes: Node[] = [];
    nodes.push({ type: 'file', lineStart: 0, lineEnd: 0, value: title });
    nodes.push({ type: 'scanData', subtype: 'serial', lineStart: 4, lineEnd: lineNumber, headers: headers2, data: data2 });

    return { language, nodes, diagnostics };
}
