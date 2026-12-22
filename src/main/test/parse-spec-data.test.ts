import * as assert from 'assert';
import * as vscode from 'vscode';

import { parseSpecDataContent } from '../parsers/spec-data';
import type { ParseResultWOVersion } from '../parser';
import { getFixtureFileContent, rangeToArray } from './util';

suite('spec-data parser', () => {
	let lines: string[];
	let result: ParseResultWOVersion;
	let expectedScanBlocks: { start: number, end: number }[];
	let expectedDocumentSymbolBlocks: { name: string, detail: string, start: number, end: number, selectionEnd: number }[];

	suiteSetup(async () => {
		const extension = vscode.extensions.getExtension('fujidana.spec-data')!;
		assert.ok(extension, 'Extension is not installed');

		const content = await getFixtureFileContent('spec-data_ok_01.spec');
		lines = content.split(/\r\n|\n/);
		result = parseSpecDataContent(content);

		expectedScanBlocks = [];
		expectedDocumentSymbolBlocks = [];
		let previousEmptyLineNumber = -1;
		for (const [lineNumber, line] of lines.entries()) {
			// Skip non-empty lines
			if (!/^\s*$/.test(line)) {
				continue;
			}

			if (lineNumber !== previousEmptyLineNumber + 1) {
				// Found a block of lines between two empty lines
				const blockStart = previousEmptyLineNumber + 1;
				const blockStartLine = lines[blockStart];
				assert.notStrictEqual(blockStartLine, undefined, `Missing fixture line: ${blockStart}`);

				const scanMatch = blockStartLine.match(/^(#S [0-9]+)\s+(\S.*)?$/);
				if (scanMatch) {
					expectedScanBlocks.push({ start: blockStart, end: lineNumber });
				}

				const symbolMatch = scanMatch ?? blockStartLine.match(/^(#[a-zA-Z][0-9]*)\s(\S.*)?$/);
				if (symbolMatch) {
					expectedDocumentSymbolBlocks.push({
						name: symbolMatch[1],
						detail: symbolMatch[2] ?? '',
						start: blockStart,
						end: lineNumber,
						selectionEnd: blockStartLine.length,
					});
				}
			}
			previousEmptyLineNumber = lineNumber;
		}
	});

	test('parses the spec-data fixture', async function () {
		assert.ok(result.nodes);
		assert.strictEqual(result.language, 'spec-data');
		assert.strictEqual(result.diagnostics.length, 0);

		assert.deepStrictEqual(result.nodes.slice(0, 3), [
			{ type: 'file', lineStart: 0, lineEnd: 0, value: './spec-data_ok_01.spec' },
			{ type: 'unknown', lineStart: 1, lineEnd: 1, kind: 'E', value: '1727941192' },
			{ type: 'date', lineStart: 2, lineEnd: 2, value: 'Thu Oct 03 16:39:52 2024' },
		]);
		assert.ok(result.nodes.some(node => node.type === 'comment' && node.value === 'spec  User = eh2user'));

		const scanHeads = result.nodes.filter(node => node.type === 'scanHead');
		const scanData = result.nodes.filter(node => node.type === 'scanData');
		assert.strictEqual(scanHeads.length, 10);
		assert.strictEqual(scanData.length, 10);
		assert.deepStrictEqual(scanData.map(node => node.data[0].length), [21, 21, 289, 21, 21, 21, 21, 21, 21, 1]);

		const firstScan = scanData[0];
		assert.ok(firstScan);
		assert.deepStrictEqual(firstScan.headers, [
			'NStageZ', 'Epoch', 'Seconds', 'Elapsed', 'Mono Enc',
			'I0', 'I2', 'MOSTAB0', 'MOSTAB1', 'Math', 'I3',
		]);
		assert.deepStrictEqual([firstScan.data[0][0], firstScan.data[0][20]], [125.62001, 129.62001]);
		assert.deepStrictEqual([firstScan.data[10][0], firstScan.data[10][20]], [3, 18]);

	});

	test('parses mesh scan data', async function () {
		assert.ok(result.nodes);
		const scanData = result.nodes.filter(node => node.type === 'scanData');
		const meshScan = scanData[2];
		assert.ok(meshScan);
		assert.strictEqual(meshScan.subtype, 'serial');
		assert.deepStrictEqual(meshScan.parameter, {
			macro: 'mesh',
			motor0: 'nx',
			start0: 82.6,
			finish0: 90.6,
			interval0: 16,
			motor1: 'nz',
			start1: 123.62,
			finish1: 131.62,
			interval1: 16,
			time: 0.2,
		});
	});

	test('creates folding ranges for scan blocks', async function () {
		assert.ok(result.foldingRanges);
		const scanStarts = new Set(expectedScanBlocks.map(block => block.start));

		assert.deepStrictEqual(
			result.foldingRanges
				.filter(range => scanStarts.has(range.start))
				.map(range => [range.start, range.end]),
			expectedScanBlocks.map(({ start, end }) => [start, end]),
		);
	});

	test('creates document symbols for scan blocks', async function () {
		assert.ok(result.documentSymbols);
		assert.deepStrictEqual(result.documentSymbols.map(symbol => ({
			name: symbol.name,
			detail: symbol.detail,
			kind: symbol.kind,
			range: rangeToArray(symbol.range),
			selectionRange: rangeToArray(symbol.selectionRange),
		})), expectedDocumentSymbolBlocks.map(({ name, detail, start, end, selectionEnd }) => ({
			name,
			detail,
			kind: vscode.SymbolKind.Key,
			range: [start, 0, end, 0],
			selectionRange: [start, 0, start, selectionEnd],
		})));
	});
});
