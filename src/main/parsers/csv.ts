import * as vscode from 'vscode';

import { transposeMatrix } from './util';
import { parseSpecScanCommand } from './spec-data';
import type { CsvLanguage, RawParseResult, Node, DefaultAxes, ScanDataNode } from '../parser';

const QUOTED_STRING_REGEX = /(?:"(?:[^"]|"")*")/;
const NUMBER_REGEX = /(?:[-+]?(?:(?:\d+(?:\.\d+)?(?:[Ee][-+]?\d+)?)|[Ii]nf(?:inity)?|nan|NAN|NaN))/;

const CSV_LINE_DETECT_REGEXP = new RegExp(
    String.raw`^${NUMBER_REGEX.source}(?<delimiter>[,\t ]|$)|(?<delimiter>[,\t ])${NUMBER_REGEX.source}(?:\k<delimiter>|$)`,
);
const SCAN_LINE_REGEXP = /^(Scan\s+(\d+)\s{3}(\S.*?)\s{3})(?:(file\s*=\s*)(\S.*?)|\*\*NO DATA FILE\*\*)(?=\s{2})\s+(\S.*?)\s{2}user\s*=\s*(\S.*)$/;

const FWF_LINE_REGEXP = new RegExp(String.raw`(?<cell>(?: *)(?<value>${NUMBER_REGEX.source}))(?: |$)`, 'gy');

type FwfLineParseResult = { values: number[], indices: number[] };

type BlockParseResult = {
    lineStart: number,
    lineEnd: number,
    headers?: string[] | undefined,
    data: (number | null)[][],
    diagnostics?: vscode.Diagnostic[] | undefined,
};

/**
 * Parses CSV content.
 * 
 * The following formats are supported and auto-detected:
 * - Fixed-width format using continuous whitespaces as a delimiter
 * - character-separated-values format using a horizontal tab, a whitespace, or a comma as a delimiter.
 */
export function parseCsvContent(text: string, language: CsvLanguage): RawParseResult {
    const lines = text.split(/\r?\n/);
    const lineCount = lines.length;
    const columnWise = language !== 'csv-row';

    const nodes: Node[] = [];
    const diagnostics: vscode.Diagnostic[] = [];

    let isSpecOutput = false;

    const acceptResult = (result: BlockParseResult, columnWise: boolean, isMatrix: boolean, defaultAxes?: DefaultAxes) => {
        // Add the read data to the nodes.
        let { lineStart, lineEnd, headers, data } = result;

        let subtype: ScanDataNode['subtype'];
        if (columnWise) { // language !== 'csv-row'
            subtype = isMatrix ? 'matrix-yx' : 'serial-xyz';
            data = transposeMatrix(result.data);
            if (!headers) {
                headers = Array(data.length).fill(0).map((_x, i) => `column ${i}`);
            }
        } else { // language === 'csv-row'
            subtype = isMatrix ? 'matrix-xy' : 'serial-xyz';
            // Create a header.
            if (!headers) {
                headers = Array(data.length).fill(0).map((_x, i) => `row ${i}`);
            }
            if (!defaultAxes) {
                defaultAxes = { mode: 'line-xy', line: [-1, data.length - 1, -1] };
            }
        }
        const node: ScanDataNode = { type: 'scanData', subtype, lineStart, lineEnd, headers, data, defaultAxes };
        nodes.push(node);
        if (result.diagnostics) {
            diagnostics.push(...result.diagnostics);
        }
    };

    for (let lineNumber = 0; lineNumber < lineCount; lineNumber++) {
        const line = lines[lineNumber];

        // Skip an empty line.
        if (line.trim().length === 0) {
            continue;
        }

        // Parse a comment line.
        if (line.startsWith('#')) {
            // Append the text to the nodes unless it's a mode line at the beginning of the file.
            if (lineNumber === 0 && /^#\s*(.*)\bmode\s*:\s*csv-(column|row)\b/.test(line)) {
                // Simply skip.
            } else {
                nodes.push({ type: 'comment', lineStart: lineNumber, lineEnd: lineNumber, value: line.substring(1).trimStart(), raw: line });
            }
            continue;
        }

        // Parse a line that looks like a spec screen output.
        const scanHeadMatch = line.match(SCAN_LINE_REGEXP);
        if (lineNumber + 2 < lineCount && lines[lineNumber + 2].trim().length === 0 && scanHeadMatch !== null) {
            // Treat specially for the case of spec screen output.
            const command = parseSpecScanCommand(lines[lineNumber + 1]);
            nodes.push({ type: 'file', lineStart: lineNumber, lineEnd: lineNumber, value: scanHeadMatch[5] ?? '**NO DATA FILE**' });
            nodes.push({ type: 'date', lineStart: lineNumber, lineEnd: lineNumber, value: scanHeadMatch[3] });
            nodes.push({ type: 'scanHead', lineStart: lineNumber, lineEnd: lineNumber + 1, index: parseInt(scanHeadMatch[2]), command });
            lineNumber += 2;
            isSpecOutput = true;
            continue;
        }

        if (!columnWise && line.startsWith('@A ')) {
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
            const result: BlockParseResult = { lineStart, lineEnd: lineNumber, data };
            acceptResult(result, false, false);
            continue;
        }

        // Try to parse fixed-width format if the line contains multiple whitespaces
        // or starts with a whitespace, and the next line has the same length.
        let fwfLineResult: FwfLineParseResult | undefined;
        if (
            columnWise &&
            (line.startsWith(' ') || line.includes('  ')) &&
            (fwfLineResult = parseFwfLine(line)) !== undefined
        ) {
            const blockResult = parseFwfBlock(lines, lineNumber, fwfLineResult);

            // In case of spec screen output, set default axes based on the scan head command.
            // The first axis (0) is the index of the scan number (`#`), the index of the motor
            // starts from 1.
            let defaultAxes: DefaultAxes | undefined;
            let scanHeadNode: Extract<Node, { type: 'scanHead' }> | undefined;
            if (isSpecOutput && (scanHeadNode = nodes.find(node => node.type === 'scanHead')) !== undefined) {
                if (scanHeadNode.command.macro === 'mesh') {
                    defaultAxes = { mode: 'heatmap-xyz', line: [1, 3, -1], xyz: [1, 2, 3] };
                } else if (scanHeadNode.command.macro === 'ascan') {
                    const n = scanHeadNode.command.axes.length;
                    defaultAxes = { mode: 'line-xy', line: [1, 1 + n, -1], xyz: [1, 2, 1 + n] };
                } else {
                    defaultAxes = { mode: 'line-xy', line: [1, 2, -1], xyz: [1, 2, 3] };
                }
            }

            // If the previous line is a header line, remove it from the nodes and treat it as headers for the data block.
            if (
                blockResult.headers &&
                nodes.length > 0 &&
                nodes[nodes.length - 1].lineStart === lineNumber - 1 &&
                (nodes[nodes.length - 1].type === 'comment' || nodes[nodes.length - 1].type === 'plaintext')
            ) {
                nodes.pop();
            }
            acceptResult(blockResult, columnWise, false, defaultAxes);
            lineNumber = blockResult.lineEnd;
            continue;
        }

        // Try to parse CSV format if the line contains a numeric value and a following
        // or preceding delimiter.
        let csvMatch: RegExpMatchArray | null;
        if ((csvMatch = line.match(CSV_LINE_DETECT_REGEXP)) !== null) {
            const blockResult = parseCsvBlock(lines, lineNumber, csvMatch.groups!.delimiter, columnWise);

            // If the previous line is a header line, remove it from the nodes and treat it as headers for the data block.
            if (
                blockResult.headers &&
                columnWise &&
                nodes.length > 0 &&
                nodes[nodes.length - 1].lineStart === lineNumber - 1 &&
                (nodes[nodes.length - 1].type === 'comment' || nodes[nodes.length - 1].type === 'plaintext')
            ) {
                nodes.pop();
            }
            acceptResult(blockResult, columnWise, true);
            lineNumber = blockResult.lineEnd;
            continue;
        }

        // If the line does not match any of the above patterns, treat it as a plaintext node.
        nodes.push({ type: 'plaintext', lineStart: lineNumber, lineEnd: lineNumber, raw: line });
    }

    if (nodes.some(node => node.type === 'scanData')) {
        return { nodes, diagnostics };
    } else {
        diagnostics.push(new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 0),
            vscode.l10n.t('Missing data.'),
        ));
        return { nodes: undefined, diagnostics };
    }
}

/**
 * Parse a line of fixed-width format text.
 * It expects that the line contains one or more numeric cells separated by one or more whitespaces.
 * It allows additional whitespaces at the end of the line.
 * The alignment over multiple lines is not checked in this function.
 * @param line The line of the text content.
 * @returns An object containing the numeric values and the indices of the delimiters, or undefined if the line does not match the pattern.
 */
function parseFwfLine(line: string): FwfLineParseResult | undefined {
    const matches = line.matchAll(FWF_LINE_REGEXP);
    const rawValues: string[] = [];
    const indices: number[] = [];

    for (const match of matches) {
        indices.push(match.index + match.groups!.cell.length);
        rawValues.push(match.groups!.value);
    }
    if (indices.length === 0 || line.substring(indices[indices.length - 1]).trim() !== '') {
        return undefined;
    } else {
        return { values: rawValues.map(raw => parseFloat(raw)), indices };
    }
}

/** Parse fixed-width format text content.
 * Consume lines until an empty line is found, the parser reaches the end of the text,
 * or the parser fails to parse the line.
 * In the last case, warning diagnostics are added to the result.
 * @param lines The lines of the text content.
 * @param lineStart The starting line number.
 * @param firstLineParseResult The result of parsing the first line, if already parsed.
 * @returns The result of parsing.
 */
function parseFwfBlock(lines: string[], lineStart: number, firstLineParseResult: FwfLineParseResult | undefined): BlockParseResult {
    const lineCount = lines.length;
    let lineNumber: number;
    const diagnostics: vscode.Diagnostic[] = [];
    const data: number[][] = [];
    let headers: string[] | undefined = undefined;

    let firstLineIndices!: number[];

    for (lineNumber = lineStart; lineNumber < lineCount; lineNumber++) {
        const line = lines[lineNumber];

        // Stop reading more lines if an empty line is found.
        if (line.trim().length === 0) {
            break;
        }

        // Parse the line. Reuse it if it is already parsed.
        const lineParseResult = lineNumber === lineStart && firstLineParseResult ?
            firstLineParseResult :
            parseFwfLine(line);

        // Stop reading lines if the line does not match the pattern.
        if (lineParseResult === undefined) {
            diagnostics.push(new vscode.Diagnostic(
                new vscode.Range(lineNumber, 0, lineNumber, line.length),
                vscode.l10n.t('The line does not match the fixed-width format.'),
                vscode.DiagnosticSeverity.Warning,
            ));
            lineNumber--;
            break;
        }

        if (lineNumber === lineStart) {
            // In case of the first line of the block,
            // 1. memorize the delimiter positions for the next lines.
            firstLineIndices = lineParseResult.indices;

            // 2. Parse the previous line as a header line if it can be split into the
            // same number of cells as the first line of the block.
            const lastIndex = firstLineIndices[firstLineIndices.length - 1];
            if (
                lineNumber > 0 &&
                lines[lineNumber - 1].length > lastIndex &&
                lines[lineNumber - 1].substring(lastIndex).trim() === ''
            ) {
                const prevLine = lines[lineNumber - 1];
                const tmpHeaders: string[] = [];
                let prevIndex = 0;
                let isSeparated = true;
                for (const index of firstLineIndices) {
                    if (prevLine.substring(index, index + 1).trim() !== '') {
                        isSeparated = false;
                        break;
                    }
                    tmpHeaders.push(prevLine.substring(prevIndex, index));
                    prevIndex = index + 1;
                }
                if (isSeparated && tmpHeaders.every(header => header.trimEnd() === header)) {
                    headers = tmpHeaders.map(header => header.trimStart());
                    lineStart--;

                    // // In the case of spec screen output, set the default axes for plotting.
                    // if (
                    //     isSpecOutput &&
                    //     tmpHeaders.length > 2 &&
                    //     tmpHeaders[0].trimStart() === '#' && tmpHeaders[0].length >= 3
                    // ) {
                    //     // Guess the main counter (DET) from the column width.
                    //     // The widths of columns in spec output are not equal to each other,
                    //     // so we can guess the DET column from the width of header text.
                    //     // See https://github.com/fujidana/vscode-spec-data/issues/48 for details.

                    //     // The column width of motors preceding DET is 9, excluding the trailing space.
                    //     let yIndex = tmpHeaders.slice(1).findIndex(header => header.length !== 9) + 1;
                    //     if (yIndex > 0 && yIndex === tmpHeaders.slice(1).findIndex(header => header.length === 10) + 1) {
                    //         // In the case the column width of counters is 9 (i.e., the same as motors),
                    //         // findIndex returns the index for the time column, whose width is always 10.
                    //         // The previous to that is column for MON (if MON exists) or DET.
                    //         yIndex -= 1;
                    //     }
                    //     defaultAxes = { mode: 'line-xy', line: [2, yIndex + 1, tmpHeaders.length] };
                    // }
                }
            }
        } else {
            // In case of the second or later line of the block,
            // 1. Check if the number of cells is the same as the first line of the block.
            if (firstLineIndices.length !== lineParseResult.indices.length) {
                diagnostics.push(new vscode.Diagnostic(
                    new vscode.Range(lineNumber, 0, lineNumber, line.length),
                    vscode.l10n.t('Mismatched column count.'),
                    vscode.DiagnosticSeverity.Warning,
                ));
                lineNumber--;
                break;
            }

            // 2. Check if the delimiter positions are the same as the first line of the block.
            // This check does not stop reading more lines, but adds a warning diagnostic to the result.
            const misalignedIndex = firstLineIndices.findIndex(
                (prevIndex, i) => prevIndex !== lineParseResult.indices[i]
            );
            if (misalignedIndex !== -1) {
                const range = new vscode.Range(
                    lineNumber,
                    misalignedIndex >= 0 ? lineParseResult.indices[misalignedIndex - 1] + 1 : 0,
                    lineNumber,
                    lineParseResult.indices[misalignedIndex]);
                diagnostics.push(new vscode.Diagnostic(
                    range,
                    vscode.l10n.t('Found a misaligned column.'),
                    vscode.DiagnosticSeverity.Information,
                ));
            }
            // prevIndices = fwfMatches.indices;
        }

        data.push(lineParseResult.values);
    }

    const lineEnd = lineNumber === lineCount ? lineCount - 1 : lineNumber;
    return { lineStart, lineEnd, headers, data, diagnostics };
}

/**
 * Parse a line of CSV (character-separated values) text.
 * @param line The line of the text content.
 * @param regexp The regular expression to match the line.
 * @returns An object containing the numeric values and the indices of the delimiters, or undefined if the line does not match the pattern.
 */
function parseCsvLine(line: string, regexp: RegExp, isHeader: true): (string | null)[] | undefined
function parseCsvLine(line: string, regexp: RegExp, isHeader: false): (number | string | null)[] | undefined;
function parseCsvLine(line: string, regexp: RegExp, isHeader: boolean): (number | string | null)[] | undefined {
    const matches: RegExpExecArray[] = [];
    const rawValues: (string | null)[] = [];
    const indices: number[] = [];

    for (const match of line.matchAll(regexp)) {
        matches.push(match);
        rawValues.push(match.groups?.cell ?? null);
        indices.push(match.index + match[0].length);
    }

    if (indices.length === 0) {
        return undefined;
    }

    // If the first cell is empty, add a null value at the beginning of the array.
    if (matches[0].groups?.delimiter !== '') {
        indices.unshift(0);
        rawValues.unshift(null);
    }

    if (line.substring(indices[indices.length - 1]).length !== 0) {
        return undefined;
    } else {
        return rawValues.map(raw => {
            if (raw !== null) {
                if (raw.startsWith('"') && raw.endsWith('"')) {
                    return raw.slice(1, -1).replace(/""/g, '"');
                } else if (!isHeader) {
                    return parseFloat(raw);
                }
            }
            return raw;
        });
    }
}

function parseCsvBlock(lines: string[], lineStart: number, delimiter: string, columnWise: boolean): BlockParseResult {
    // Create a regular expression depending on `delimiter`.
    // If the delimiter is a whitespace or an empty string (the latter is the case of a
    // single-column CSV), an empty cell is not allowed.
    let headRegexp: RegExp;
    let bodyRegexp: RegExp;
    if (delimiter === ',') {
        headRegexp = new RegExp(String.raw`(?<delimiter>,|^)(?<cell>${QUOTED_STRING_REGEX.source}|[^,]+)`, 'gy');
        bodyRegexp = new RegExp(String.raw`(?<delimiter>,|^)(?<cell>${QUOTED_STRING_REGEX.source}|${NUMBER_REGEX.source})?`, 'gy');
    } else if (delimiter === '\t') {
        headRegexp = new RegExp(String.raw`(?<delimiter>\t|^)(?<cell>${QUOTED_STRING_REGEX.source}|[^\t]+)`, 'gy');
        bodyRegexp = new RegExp(String.raw`(?<delimiter>\t|^)(?<cell>${QUOTED_STRING_REGEX.source}|${NUMBER_REGEX.source})?`, 'gy');
    } else if (delimiter === ' ') {
        headRegexp = new RegExp(String.raw`(?<delimiter> |^)(?<cell>${QUOTED_STRING_REGEX.source}|[^ ]+)`, 'gy');
        bodyRegexp = new RegExp(String.raw`(?<delimiter> |^)(?<cell>${QUOTED_STRING_REGEX.source}|${NUMBER_REGEX.source})?`, 'gy');
    } else {
        headRegexp = new RegExp(String.raw`(?<delimiter>^)(?<cell>${QUOTED_STRING_REGEX.source})`, 'gy');
        bodyRegexp = new RegExp(String.raw`(?<delimiter>^)(?<cell>${QUOTED_STRING_REGEX.source}|${NUMBER_REGEX.source})?`, 'gy');
    }

    const lineCount = lines.length;
    let lineNumber: number;
    const diagnostics: vscode.Diagnostic[] = [];
    const data: (number | null)[][] = [];
    let headers: string[] | undefined = undefined;

    let columnCount = 0;

    for (lineNumber = lineStart; lineNumber < lineCount; lineNumber++) {
        const line = lines[lineNumber];

        // Stop reading more lines if an empty line is found.
        if (line.trim().length === 0) {
            break;
        }

        // Parse the line.
        const lineParseResult = parseCsvLine(line, bodyRegexp, false);

        // Stop reading lines if the line does not match the pattern.
        if (lineParseResult === undefined) {
            diagnostics.push(new vscode.Diagnostic(
                new vscode.Range(lineNumber, 0, lineNumber, line.length),
                vscode.l10n.t('The line does not match the character-separated values format.'),
                vscode.DiagnosticSeverity.Warning,
            ));

            if (lineNumber !== lineStart) {
                lineNumber--;
            }

            break;
        }

        if (lineNumber === lineStart) {
            // In case of the first line of the block,
            // 1. memorize the column count for the next lines.
            columnCount = lineParseResult.length;

            // 2. Parse the previous line as a header line if it can be split into the
            // same number of cells as the first line of the block.
            if (columnWise && lineNumber > 0) {
                let prevLine = lines[lineNumber - 1];
                if (prevLine.startsWith('#')) {
                    prevLine = prevLine.substring(1).trimStart();
                }
                const tempHeaders = parseCsvLine(prevLine, headRegexp, true);
                if (tempHeaders && tempHeaders.length === columnCount) {
                    headers = tempHeaders.map(header => header ?? '');
                    lineStart--;
                }
            }
        } else {
            // In case of the second or later line of the block,
            // 1. Check if the number of cells is the same as the first line of the block.
            if (columnCount !== lineParseResult.length) {
                diagnostics.push(new vscode.Diagnostic(
                    new vscode.Range(lineNumber, 0, lineNumber, line.length),
                    vscode.l10n.t('Mismatched column count.'),
                    vscode.DiagnosticSeverity.Warning,
                ));
                lineNumber--;
                break;
            }
        }
        data.push(lineParseResult.map(map => typeof map === 'number' ? map : null));
    }
    const lineEnd = lineNumber === lineCount ? lineCount - 1 : lineNumber;
    return { lineStart, lineEnd, headers, data, diagnostics };
}
