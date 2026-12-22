import * as vscode from 'vscode';

// Internal language IDs defined by this extension.
export const SPEC_DATA_FILTER = { language: 'spec-data' } as const;
export const CSV_COLUMN_FILTER = { language: 'csv-column' } as const;
export const CSV_ROW_FILTER = { language: 'csv-row' } as const;
export const DPPMCA_FILTER = { language: 'dppmca' } as const;
export const CHIPLOT_FILTER = { language: 'chiplot' } as const;

// External language IDs, defined by other extensions.
export const CSV_FILTER = { language: 'csv' } as const;
export const TSV_FILTER = { language: 'tsv' } as const;

const CSV_DOCUMENT_SELECTOR = [CSV_COLUMN_FILTER, CSV_ROW_FILTER, CSV_FILTER, TSV_FILTER] as const;
// const CSV_LANGUAGES = CSV_DOCUMENT_SELECTOR.map(filter => filter.language);
// typeof CSV_LANGUAGES[number];
type CsvLanguage = typeof CSV_DOCUMENT_SELECTOR[number]['language'];

export const DOCUMENT_SELECTOR = [SPEC_DATA_FILTER, CSV_COLUMN_FILTER, CSV_ROW_FILTER, CSV_FILTER, TSV_FILTER, DPPMCA_FILTER, CHIPLOT_FILTER] as const;
// const LANGUAGE_IDS = DOCUMENT_SELECTOR.map(filter => filter.language);
// export type SupportedLanguage = typeof LANGUAGE_IDS[number];
export type SupportedLanguage = typeof DOCUMENT_SELECTOR[number]['language'];

export type Node = FileNode | DateNode | CommentNode | NameListNode | MnemonicListNode | ValueListNode | ScanHeadNode | ScanDataNode | UnknownNode;

interface BaseNode { type: string, lineStart: number, lineEnd: number }
interface BaseListNode extends BaseNode { kind: string, values: string[] | number[] }

interface FileNode extends BaseNode { type: 'file', value: string }
interface DateNode extends BaseNode { type: 'date', value: string }
interface CommentNode extends BaseNode { type: 'comment', value: string }
interface NameListNode extends BaseListNode { type: 'nameList', kind: 'motor' | 'counter', values: string[] }
interface MnemonicListNode extends BaseListNode { type: 'mnemonicList', kind: 'motor' | 'counter', values: string[] }
interface ValueListNode extends BaseListNode { type: 'valueList', kind: 'motor', values: number[] }
interface ScanHeadNode extends BaseNode { type: 'scanHead', index: number, code: string }
interface ScanDataNode extends BaseNode { type: 'scanData', subtype: ScanDataSubtype, headers: string[], data: number[][], parameter?: ScanParameter, defaultAxes?: AxisIndexes }
interface UnknownNode extends BaseNode { type: 'unknown', kind: string, value: string }

type ScanDataSubtype = 'serial' | 'matrix-xy' | 'matrix-yx';

type ScanParameter = MeshScanParameter | FScanParameter;

interface MeshScanParameter {
    macro: 'mesh';
    motor0: string;
    start0: number;
    finish0: number;
    interval0: number;
    motor1: string;
    start1: number;
    finish1: number;
    interval1: number;
    time: number;
}

interface FScanParameter {
    macro: 'fscan';
    file: string;
    time: string | number;
}

interface AxisIndexes { line?: [number, number, number] }

export type ParseResult = ParseSuccess | ParseFailure;
export type ParseResultWOVersion = Omit<ParseSuccess, 'version'> | Omit<ParseFailure, 'version'>;

interface ParseSuccess {
    language: SupportedLanguage;
    version: number;
    nodes: Node[];
    diagnostics: vscode.Diagnostic[];
    foldingRanges?: vscode.FoldingRange[];
    documentSymbols?: vscode.DocumentSymbol[];
}

interface ParseFailure {
    language: string;
    version: number;
    nodes: undefined;
    diagnostics: vscode.Diagnostic[];
    foldingRanges?: undefined;
    documentSymbols?: undefined;
};

/**
 * Parse a text document.
 * @param document The text document to parse.
 * @param diagnosticCollection The diagnostic collection to update.
 * @param token A cancellation token.
 * @returns The result of parsing. If cancelled, return `undefined`.
 */
export function parseDocument(document: vscode.TextDocument, diagnosticCollection: vscode.DiagnosticCollection, token: vscode.CancellationToken): ParseResult | undefined;
export function parseDocument(document: vscode.TextDocument, diagnosticCollection: vscode.DiagnosticCollection, token?: undefined): ParseResult;
export function parseDocument(document: vscode.TextDocument, diagnosticCollection: vscode.DiagnosticCollection, token: vscode.CancellationToken | undefined): ParseResult | undefined;
export function parseDocument(document: vscode.TextDocument, diagnosticCollection: vscode.DiagnosticCollection, token?: vscode.CancellationToken): ParseResult | undefined {
    let parseResult: ParseResultWOVersion | undefined;
    if (vscode.languages.match(SPEC_DATA_FILTER, document)) {
        parseResult = parseSpecDataContent(document.getText(), token);
    } else if (vscode.languages.match(CSV_COLUMN_FILTER, document)) {
        parseResult = parseCsvContent(document.getText(), CSV_COLUMN_FILTER.language, token);
    } else if (vscode.languages.match(CSV_ROW_FILTER, document)) {
        parseResult = parseCsvContent(document.getText(), CSV_ROW_FILTER.language, token);
    } else if (vscode.languages.match(CSV_FILTER, document)) {
        parseResult = parseCsvContent(document.getText(), CSV_FILTER.language, token);
    } else if (vscode.languages.match(TSV_FILTER, document)) {
        parseResult = parseCsvContent(document.getText(), TSV_FILTER.language, token);
    } else if (vscode.languages.match(DPPMCA_FILTER, document)) {
        parseResult = parseDppmcaContent(document.getText(), token);
    } else if (vscode.languages.match(CHIPLOT_FILTER, document)) {
        parseResult = parseChiplotContent(document.getText(), token);
    } else {
        const diagnostics = [new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 0),
            vscode.l10n.t('Unsupported language: {0}.', document.languageId),
        )];
        parseResult = { language: document.languageId, nodes: undefined, diagnostics };
    }

    // Update the diagnostics for the document unless parsing is cancelled.
    if (parseResult === undefined) {
        return undefined;
    } else {
        diagnosticCollection.set(document.uri, parseResult.diagnostics);
        return { version: document.version, ...parseResult };;
    }
}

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
