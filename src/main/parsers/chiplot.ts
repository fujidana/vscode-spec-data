import * as vscode from 'vscode';

import { transposeMatrix, validate2DArraySize } from './util';
import type { RawParseResult, Node } from '../parser';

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
 * @returns The result of parsing.
 */
export function parseChiplotContent(text: string): RawParseResult {
    const lines = text.split(/\r?\n/);
    const lineCount = lines.length;
    const diagnostics: vscode.Diagnostic[] = [];

    if (lineCount < 6) {
        diagnostics.push(new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 0),
            vscode.l10n.t('Too few lines.'),
        ));
        return { nodes: undefined, diagnostics };
    }

    let rowCount = 0;
    let rowCountRange: vscode.Range;
    const title = lines[0].trim();
    const headers = (lines[1] + '  ' + lines[2]).trim().split(/\s{2,}/);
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

    const parseLine = (line: string): number[] => {
        const trimmedLine = line.trim();
        return trimmedLine.length === 0 ?
            [] :
            trimmedLine.split(/\s+/).map(cell => parseFloat(cell));
    };

    // Read the first line of data and check the number of columns.
    let lineNumber = 4;
    const line = lines[lineNumber];
    const array2d: (number | null)[][] = [];
    array2d.push(parseLine(line));
    const columnCount = array2d[0].length;

    if (array2d[0].length < 2) {
        diagnostics.push(new vscode.Diagnostic(
            new vscode.Range(lineNumber, 0, lineNumber, line.length),
            vscode.l10n.t('Too few columns.'),
            vscode.DiagnosticSeverity.Error,
        ));
        return { nodes: undefined, diagnostics };
    }

    // Read the rest of lines.
    for (lineNumber = 5; lineNumber < lineCount; lineNumber++) {
        const line = lines[lineNumber];
        // If the last line is empty, ignore it.
        if (lineNumber === lineCount - 1 && line.trim().length === 0) {
            break;
        }
        array2d.push(parseLine(line));
    }

    // Normalize the number of columns in each row.
    diagnostics.push(...validate2DArraySize(array2d, columnCount, null, 4, lines));

    if (rowCount > 0 && array2d.length !== rowCount) {
        diagnostics.push(new vscode.Diagnostic(
            rowCountRange,
            vscode.l10n.t('Value not equal to number of rows in the following data block ({0}).', array2d.length),
            vscode.DiagnosticSeverity.Warning,
        ));
    }

    // Adjust the number of headers (axis labels) to match the number of columns.
    if (headers.length < columnCount) {
        for (let index = headers.length; index < columnCount; index++) {
            headers.push(`[column ${index.toString()}]`);
        }
    } else {
        headers.length = columnCount;
    }

    const nodes: Node[] = [];
    nodes.push({ type: 'file', lineStart: 0, lineEnd: 0, value: title });
    nodes.push({ type: 'scanData', subtype: 'serial', lineStart: 4, lineEnd: lineNumber, headers: headers, data: transposeMatrix(array2d) });

    return { nodes, diagnostics };
}
