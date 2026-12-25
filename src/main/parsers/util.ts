import * as vscode from 'vscode';

/**
 * Transposes a 2D array (matrix).
 * @param array2d The 2D array to transpose. Each inner array must have the same length.
 * @returns The transposed 2D array.
 * @param array2d 
 */
export function transposeMatrix<T, U>(array2d: (T)[][] | (U)[][]): ((T)[] | (U)[])[];
export function transposeMatrix<T, U>(array2d: (T | null)[][] | (U | null)[][]): ((T | null)[] | (U | null)[])[];
export function transposeMatrix<T>(array2d: (T)[][]): (T)[][];
export function transposeMatrix<T>(array2d: (T | null)[][]): (T | null)[][];
export function transposeMatrix<T>(array2d: (T | null)[][]): (T | null)[][] {
    return array2d.length > 0
        ? array2d[0].map((_, col) => array2d.map(row => row[col]))
        : array2d;
}

/**
 * Pads or truncates each row of a 2D array in place and generates diagnostics for rows that do not match the expected column count.
 * @param array2d The 2D array to pad.
 * @param columnNumber The number of columns to ensure.
 * @param padding The value to use for padding.
 * @param headerName The name of the header.
 * @param lineOffset The offset of the first line.
 * @param lines The lines of the document.
 * @returns Diagnostics for rows that do not match the expected column count.
 */
export function validate2DArraySize<T>(array2d: (T | null)[][], columnNumber: number, padding: T | null, lineOffset: number, lines: string[]): vscode.Diagnostic[] {
    const diagnostics: vscode.Diagnostic[] = [];
    for (const [rowIndex, items] of array2d.entries()) {
        if (items.length === columnNumber) {
            continue;
        }
        const message = vscode.l10n.t('Expected {0} fields per line, but found {1}.', columnNumber, items.length);
        const lineIndex = lineOffset + rowIndex;
        const range = new vscode.Range(lineIndex, 0, lineIndex, lines[lineIndex].length);
        diagnostics.push(new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Warning));
        if (items.length < columnNumber) {
            items.push(...Array<T | null>(columnNumber - items.length).fill(padding));
        } else {
            items.splice(columnNumber);
        }
    }
    return diagnostics;
}
