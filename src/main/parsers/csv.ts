import * as vscode from 'vscode';

import { CSV_COLUMN_FILTER, CSV_ROW_FILTER, CSV_FILTER, TSV_FILTER, type Node, AxisIndexes, ParseResultWOVersion } from '../parser';

const CSV_DOCUMENT_SELECTOR = [CSV_COLUMN_FILTER, CSV_ROW_FILTER, CSV_FILTER, TSV_FILTER] as const;
// const CSV_LANGUAGES = CSV_DOCUMENT_SELECTOR.map(filter => filter.language);
// typeof CSV_LANGUAGES[number];
type CsvLanguage = typeof CSV_DOCUMENT_SELECTOR[number]['language'];

/**
 * Parses CSV content.
 * 
 * The following formats are supported and auto-detected:
 * - Fixed-width format using continuous whitespaces as a delimiter
 * - character-separated-values format using a horizontal tab, a whitespace, or a comma as a delimiter.
 */
export function parseCsvContent(text: string, language: CsvLanguage, token: vscode.CancellationToken): ParseResultWOVersion | undefined;
export function parseCsvContent(text: string, language: CsvLanguage, token?: undefined): ParseResultWOVersion;
export function parseCsvContent(text: string, language: CsvLanguage, token: vscode.CancellationToken | undefined): ParseResultWOVersion | undefined;
export function parseCsvContent(text: string, language: CsvLanguage, token?: vscode.CancellationToken): ParseResultWOVersion | undefined {
    const lines = text.split(/\r\n|\n/);
    const lineCount = lines.length;

    const nodes: Node[] = [];
    const diagnostics: vscode.Diagnostic[] = [];

    const SCAN_LINE_REGEXP = /^(Scan\s+(\d+)\s{3}(\S.*?)\s{3})(?:(file\s*=\s*)(\S.*?)|\*\*NO DATA FILE\*\*)(?=\s{2})\s+(\S.*?)\s{2}user\s*=\s*(\S.*)$/;
    let scanHeadMatch: RegExpMatchArray | null;
    let isSpecOutput = false;

    // TODO: Parsing numeric values more strictly.
    // JavaScript has two built-in functions to parse numeric values from a string: `parseFloat` and `Number`.
    // The former parses a number at the beginning of the string and ignores the rest, 
    // while the latter parses the whole string and returns NaN if it contains non-numeric characters.
    // Another difference is that the former returns 0 for an empty string, while the latter returns NaN.
    // Therefore, each function has good and bad points for parsing cells strictly.
    // Currently only the first line in the data block is strictly validated using regular expressions,
    // and the rest of lines are parsed using `parseFloat` for simplicity and performance.

    for (let lineNumber = 0; lineNumber < lineCount; lineNumber++) {
        if (token?.isCancellationRequested) { return undefined; }

        const line = lines[lineNumber];

        if (line.trim().length === 0) {
            // Skip an empty line.

        } else if (line.startsWith('#')) {
            // Append the text to the nodes unless it's a mode line.
            if (lineNumber === 0 && /^#\s*(.*)\bmode\s*:\s*csv-(column|row)\b/.test(line)) {
                // Simply skip.
            } else {
                nodes.push({ type: 'comment', lineStart: lineNumber, lineEnd: lineNumber, value: line.substring(1) });
            }

        } else if (lineNumber + 2 < lineCount && lines[lineNumber + 2].trim().length === 0 && (scanHeadMatch = line.match(SCAN_LINE_REGEXP)) !== null) {
            // Treat specially for the case of spec screen output.
            nodes.push({ type: 'file', lineStart: lineNumber, lineEnd: lineNumber, value: scanHeadMatch[5] ?? '**NO DATA FILE**' });
            nodes.push({ type: 'scanHead', lineStart: lineNumber, lineEnd: lineNumber, index: parseInt(scanHeadMatch[2]), code: lines[lineNumber + 1] });
            nodes.push({ type: 'date', lineStart: lineNumber, lineEnd: lineNumber, value: scanHeadMatch[3] });
            lineNumber += 2;
            isSpecOutput = true;

        } else if (language === 'csv-row' && line.startsWith('@A ')) {
            // If the line starts with "@A", it is data in ESRF's MCA format.
            // Trim the prefix ("@A") and concatenate lines that end with a backslash.
            const lineStart = lineNumber;
            let line2 = line.substring(3);
            while (line2.endsWith('\\') && lineNumber + 1 < lineCount) {
                line2 = line2.slice(0, -1) + lines[lineNumber + 1];
                lineNumber++;
            }
            const cells = line2.trim().split(/\s+/);

            if (cells.length === 0) { continue; }
            const data: number[][] = [cells.map(cell => parseFloat(cell))];
            nodes.push(makeScanDataNode(language !== 'csv-row', undefined, data, lineStart, lineNumber));

        } else {
            // First try to detect fixed-width format if the line contains 
            // multiple whitespaces or starts with a whitespace, and the
            // next line has the same length.
            if (
                (line.startsWith(' ') || line.includes('  ')) &&
                lineNumber + 1 < lineCount &&
                line.length === lines[lineNumber + 1].length
            ) {
                const indexesInRow: [number, number, number][] = [];
                const dataInRow0: number[] = [];
                const fwfMatchAll = line.matchAll(/(( *)([+\-]?(?:\d+(?:\.\d+)?(?:e[+\-]?\d+)?)|inf(?:inity)?|nan))( |$)/igy);
                for (const match of fwfMatchAll) {
                    indexesInRow.push([match.index, match.index + match[1].length, match.index + match[0].length]);
                    dataInRow0.push(parseFloat(match[3]));
                }

                // Regard as a fixed-width format if the line perfectly matches the pattern
                // (reaching the end of line after the last match), 
                if (indexesInRow.length !== 0 && indexesInRow[indexesInRow.length - 1][2] === line.length) {
                    const data: number[][] = [dataInRow0];
                    let headers: string[] | undefined = undefined;
                    let defaultAxes: AxisIndexes | undefined = undefined;

                    // If the previous line has the same line length and delimiter positions,
                    // treat it as a header lines for columns.
                    if (lineNumber > 0 && lines[lineNumber - 1].length === line.length) {
                        const prevLine = lines[lineNumber - 1];
                        const tmpHeaders: string[] = [];
                        let isPrevLineHeader = indexesInRow.every(([start, end0, end1]) => {
                            tmpHeaders.push(prevLine.substring(start, end0));
                            return (end0 === end1 || prevLine.substring(end0, end1) === ' ');
                        });
                        isPrevLineHeader = isPrevLineHeader && tmpHeaders.every(header => header.trimEnd() === header);
                        if (isPrevLineHeader) {
                            const prevNode = nodes[nodes.length - 1];
                            if (prevNode && (prevNode.type === 'comment' || prevNode.type === 'unknown') && prevNode.lineStart === lineNumber - 1) {
                                nodes.pop();
                            }

                            // In the case of spec screen output, set the default axes for plotting.
                            if (
                                isSpecOutput &&
                                tmpHeaders.length > 2 &&
                                tmpHeaders[0].trimStart() === '#' && tmpHeaders[0].length >= 3
                            ) {
                                // Guess the main counter (DET) from the column width.

                                // The widths of columns in spec output are not equal to each other,
                                // so we can guess the DET column from the width of header text.
                                // See https://github.com/fujidana/vscode-spec-data/issues/48 for details.

                                // The column width of motors preceding DET is 9, excluding the trailing space.
                                let yIndex = tmpHeaders.slice(1).findIndex(header => header.length !== 9) + 1;
                                if (yIndex > 0 && yIndex === tmpHeaders.slice(1).findIndex(header => header.length === 10) + 1) {
                                    // In the case the column width of counters is 9 (i.e., the same as motors),
                                    // findIndex returns the index for the time column, whose width is always 10.
                                    // The previous to that is column for MON (if MON exists) or DET.
                                    yIndex -= 1;
                                }
                                defaultAxes = { line: [2, yIndex + 1, tmpHeaders.length] };
                            }

                            headers = tmpHeaders.map(header => header.trimStart());
                        }
                    }

                    // Read the rest of lines and append numeric cells to `data`.
                    const lineStart = lineNumber;
                    for (lineNumber = lineStart + 1; lineNumber < lineCount; lineNumber++) {
                        const lineI = lines[lineNumber];

                        // Stop reading more lines if an empty line or a comment line is found.
                        // Exit with an error if the line length is different from the first line of the block.
                        if (lineI.length === 0 || lineI.startsWith('#')) {
                            lineNumber--;
                            break;
                        } else if (lineI.length !== line.length) {
                            diagnostics.push(new vscode.Diagnostic(
                                new vscode.Range(lineNumber, 0, lineNumber, lineI.length),
                                vscode.l10n.t('Mismatched line length.'),
                                vscode.DiagnosticSeverity.Warning,
                            ));
                            lineNumber--;
                            break;
                        }

                        // Append numeric cells in the line to `data`.
                        // Exit with an error if the delimiter positions are different from the first line of the block.
                        const dataInRowI: number[] = [];
                        const misaligned = indexesInRow.find(([start, end0, end1]) => {
                            dataInRowI.push(parseFloat(lineI.substring(start, end0)));
                            return end0 !== end1 && lineI.substring(end0, end1) !== ' ';
                        });
                        if (misaligned) {
                            diagnostics.push(new vscode.Diagnostic(
                                new vscode.Range(lineNumber, misaligned[0], lineNumber, misaligned[2]),
                                vscode.l10n.t('Expected a whitespace as a delimiter.'),
                            ));
                            return { language, nodes: undefined, diagnostics };
                        }
                        data.push(dataInRowI);
                    }
                    nodes.push(makeScanDataNode(language !== 'csv-row', headers, data, lineStart, lineNumber, defaultAxes));
                    continue;
                }
            }

            // Second, try to detect a character-separated format whose delimiter is
            // a horizontal tab, a whitespace, or a comma.
            const csvMatchAll = [...line.matchAll(/([+\-]?(?:\d+(?:\.\d+)?(?:e[+\-]?\d+)?)|inf(?:inity)?|nan)( |,|\t|$)/igy)];
            if (
                csvMatchAll.length !== 0 &&
                csvMatchAll.every((match, i, arr) => i === arr.length - 1 ? match[2].length === 0 : match[2] === arr[0][2])
            ) {
                const delimiter = csvMatchAll[0][2];
                const dataInRow0 = csvMatchAll.map(match => parseFloat(match[1]));
                const data: number[][] = [dataInRow0];
                let headers: string[] | undefined = undefined;

                // If the previous line has the same number of cells, treat 
                // them as column header items.
                if (lineNumber > 0) {
                    let prevLine = lines[lineNumber - 1];
                    if (prevLine.startsWith('#')) {
                        prevLine = prevLine.substring(1).trimStart();
                    }
                    const delimiter2 = delimiter === '\t' ? '\\t' : delimiter === '' ? '$' : delimiter;
                    const csvHeaderRegExp = new RegExp(`(?:("(?:""|[^"])*")|([^${delimiter2}]+))(${delimiter2}|$)`, 'gy');
                    const csvHeaderMatchAll = [...prevLine.matchAll(csvHeaderRegExp)];
                    if (
                        csvHeaderMatchAll.length === dataInRow0.length &&
                        csvHeaderMatchAll.every((match, i, arr) => i === arr.length - 1 ? match[3].length === 0 : match[3] === delimiter)
                    ) {
                        headers = csvHeaderMatchAll.map(match => {
                            if (match[1]) {
                                return match[1].slice(1, -1).replace(/""/g, '"');
                            } else if (match[2]) {
                                return match[2];
                            } else {
                                return '';
                            }
                        });
                        const prevNode = nodes[nodes.length - 1];
                        if (prevNode && (prevNode.type === 'comment' || prevNode.type === 'unknown') && prevNode.lineStart === lineNumber - 1) {
                            nodes.pop();
                        }
                    }
                }

                // Read the rest of lines and append numeric cells to `data`.
                const lineStart = lineNumber;
                for (lineNumber = lineStart + 1; lineNumber < lineCount; lineNumber++) {
                    const lineI = lines[lineNumber];

                    // Stop reading more lines if an empty line or a comment line is found.
                    // Exit with an error if the line length is different from the first line of the block.
                    if (lineI.length === 0 || lineI.startsWith('#')) {
                        lineNumber--;
                        break;
                    } else {
                        const dataInRowI = delimiter.length > 0 ?
                            lineI.split(delimiter) :
                            [lineI];
                        if (dataInRowI.length !== dataInRow0.length) {
                            diagnostics.push(new vscode.Diagnostic(
                                new vscode.Range(lineNumber, 0, lineNumber, lineI.length),
                                vscode.l10n.t('Mismatched column count.'),
                            ));
                            return { language, nodes: undefined, diagnostics };
                        }
                        data.push(dataInRowI.map(cell => parseFloat(cell)));
                    }
                }
                nodes.push(makeScanDataNode(language !== 'csv-row', headers, data, lineStart, lineNumber));
                continue;
            }
            nodes.push({ type: 'unknown', kind: '', lineStart: lineNumber, lineEnd: lineNumber, value: line });
        }
    }

    if (nodes.some(node => node.type === 'scanData')) {
        return { language, nodes, diagnostics };
    }

    function makeScanDataNode(columnWise: boolean, headers: string[] | undefined, data: number[][], lineStart: number, lineEnd: number, defaultAxes?: AxisIndexes): Node {
        // Add the read data to the nodes.
        let subtype: 'matrix-xy' | 'matrix-yx';
        if (columnWise) { // language !== 'csv-row'
            subtype = 'matrix-yx';
            // Transpose the two-dimensional data array.
            data = data[0].map((_, colIndex) => data.map(row => row[colIndex]));
            // Create a header if not exists.
            if (!headers) {
                headers = Array(data.length).fill(0).map((_x, i) => `column ${i}`);
            }
        } else { // language === 'csv-row'
            subtype = 'matrix-xy';
            // Create a header.
            headers = Array(data.length).fill(0).map((_x, i) => `row ${i}`);
        }
        return { type: 'scanData', subtype, lineStart, lineEnd, headers, data, defaultAxes };
    }
}
