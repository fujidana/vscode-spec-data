import * as vscode from 'vscode';

import { parseSpecDataContent } from './parsers/spec-data';
import { parseCsvContent } from './parsers/csv';
import { parseDppmcaContent } from './parsers/dppmca';
import { parseChiplotContent } from './parsers/chiplot';

// Internal language IDs defined by this extension.
export const SPEC_DATA_FILTER = { language: 'spec-data' } as const;
export const CSV_COLUMN_FILTER = { language: 'csv-column' } as const;
export const CSV_ROW_FILTER = { language: 'csv-row' } as const;
export const DPPMCA_FILTER = { language: 'dppmca' } as const;
export const CHIPLOT_FILTER = { language: 'chiplot' } as const;

// External language IDs, possibly defined by another extension.
export const CSV_FILTER = { language: 'csv' } as const;
export const TSV_FILTER = { language: 'tsv' } as const;

const CSV_DOCUMENT_SELECTOR = [CSV_COLUMN_FILTER, CSV_ROW_FILTER, CSV_FILTER, TSV_FILTER] as const;
// const CSV_LANGUAGES = CSV_DOCUMENT_SELECTOR.map(filter => filter.language);
// typeof CSV_LANGUAGES[number];
export type CsvLanguage = typeof CSV_DOCUMENT_SELECTOR[number]['language'];

export const DOCUMENT_SELECTOR = [SPEC_DATA_FILTER, CSV_COLUMN_FILTER, CSV_ROW_FILTER, CSV_FILTER, TSV_FILTER, DPPMCA_FILTER, CHIPLOT_FILTER] as const;
// const LANGUAGE_IDS = DOCUMENT_SELECTOR.map(filter => filter.language);
// export type SupportedLanguage = typeof LANGUAGE_IDS[number];
export type SupportedLanguage = typeof DOCUMENT_SELECTOR[number]['language'];

export type Node = FileNode | DateNode | CommentNode | NameListNode | MnemonicListNode | ValueListNode | TableDataNode | ScanHeadNode | ScanDataNode | UnknownNode;

interface BaseNode { type: string, lineStart: number, lineEnd: number }
interface BaseListNode extends BaseNode { kind: string, values: string[] | number[] }

export interface FileNode extends BaseNode { type: 'file', value: string }
export interface DateNode extends BaseNode { type: 'date', value: string }
export interface CommentNode extends BaseNode { type: 'comment', value: string }
export interface NameListNode extends BaseListNode { type: 'nameList', kind: 'motor' | 'counter', values: string[] }
export interface MnemonicListNode extends BaseListNode { type: 'mnemonicList', kind: 'motor' | 'counter', values: string[] }
export interface ValueListNode extends BaseListNode { type: 'valueList', kind: 'motor', values: number[] }
export interface TableDataNode extends BaseNode { type: 'tableData', kind: string, values: ((string | null)[] | (number | null)[])[], keyIndex?: number, headers?: string[] }
export interface ScanHeadNode extends BaseNode { type: 'scanHead', index: number, code: string }
export interface ScanDataNode extends BaseNode { type: 'scanData', subtype: ScanDataSubtype, headers: string[], data: number[][], parameter?: ScanParameter, defaultAxes?: AxisIndexes }
export interface UnknownNode extends BaseNode { type: 'unknown', kind: string, value: string }

type ScanDataSubtype = 'serial' | 'matrix-xy' | 'matrix-yx';

export type ScanParameter = MeshScanParameter | FScanParameter;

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

export interface AxisIndexes { line?: [number, number, number] }

export type ParseResult = ParseSuccess | ParseFailure;
export type RawParseResult = Omit<ParseSuccess, 'language' | 'version'> | Omit<ParseFailure, 'language' | 'version'>;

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
    let rawParseResult: RawParseResult | undefined;
    let language: SupportedLanguage | undefined;

    if (vscode.languages.match(SPEC_DATA_FILTER, document)) {
        rawParseResult = parseSpecDataContent(document.getText(), token);
        language = SPEC_DATA_FILTER.language;
    } else if (vscode.languages.match(CSV_COLUMN_FILTER, document)) {
        rawParseResult = parseCsvContent(document.getText(), CSV_COLUMN_FILTER.language, token);
        language = CSV_COLUMN_FILTER.language;
    } else if (vscode.languages.match(CSV_ROW_FILTER, document)) {
        rawParseResult = parseCsvContent(document.getText(), CSV_ROW_FILTER.language, token);
        language = CSV_ROW_FILTER.language;
    } else if (vscode.languages.match(CSV_FILTER, document)) {
        rawParseResult = parseCsvContent(document.getText(), CSV_FILTER.language, token);
        language = CSV_FILTER.language;
    } else if (vscode.languages.match(TSV_FILTER, document)) {
        rawParseResult = parseCsvContent(document.getText(), TSV_FILTER.language, token);
        language = TSV_FILTER.language;
    } else if (vscode.languages.match(DPPMCA_FILTER, document)) {
        rawParseResult = parseDppmcaContent(document.getText());
        language = DPPMCA_FILTER.language;
    } else if (vscode.languages.match(CHIPLOT_FILTER, document)) {
        rawParseResult = parseChiplotContent(document.getText(), token);
        language = CHIPLOT_FILTER.language;
    } else {
        const diagnostics = [new vscode.Diagnostic(
            new vscode.Range(0, 0, 0, 0),
            vscode.l10n.t('Unsupported language: {0}.', document.languageId),
        )];
        diagnosticCollection.set(document.uri, diagnostics);
        return { version: document.version, language: document.languageId, nodes: undefined, diagnostics };
    }

    // Update the diagnostics for the document unless parsing is cancelled.
    if (rawParseResult === undefined) {
        return undefined;
    } else {
        diagnosticCollection.set(document.uri, rawParseResult.diagnostics);
        return { version: document.version, language, ...rawParseResult };;
    }
}
