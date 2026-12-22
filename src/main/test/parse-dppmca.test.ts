import * as assert from 'assert';
import * as vscode from 'vscode';

import { parseDppmcaContent } from '../parsers/dppmca';
import type { ParseResultWOVersion } from '../parser';
import { getFixtureFileContent, rangeToArray } from './util';

suite('DPPMCA parser', () => {
	let result: ParseResultWOVersion;
	let lines: string[];
	let expectedBlocks: { name: string, start: number, end: number }[];

	suiteSetup(async () => {
		const extension = vscode.extensions.getExtension('fujidana.spec-data')!;
		assert.ok(extension, 'Extension is not installed');

		const content = await getFixtureFileContent('dppmca_ok_01.mca');
		result = parseDppmcaContent(content);
		lines = content.split(/\r\n|\n/);

		const headerLineMap: Map<string, number> = new Map();
		for (const [lineNumber, line] of lines.entries()) {
			const match = line.match(/^<<([a-zA-Z0-9_ ]+)>>$/);
			if (match) {
				headerLineMap.set(match[1], lineNumber);
			}
		}

		const getSectionRange = (headerStartName: string, headerEndName: string, offset: number) => {
			const start = headerLineMap.get(headerStartName);
			const end = headerLineMap.get(headerEndName);
			if (start === undefined) {
				assert.fail(`Missing fixture header: ${headerStartName}`);
			} else if (end === undefined) {
				assert.fail(`Missing fixture header: ${headerEndName}`);
			}
			return { name: headerStartName, start: start, end: end + offset };
		};

		expectedBlocks = [
			getSectionRange('PMCA SPECTRUM', 'CALIBRATION', -1),
			getSectionRange('CALIBRATION', 'ROI', -1),
			getSectionRange('ROI', 'DATA', -1),
			getSectionRange('DATA', 'END', 0),
			getSectionRange('DP5 CONFIGURATION', 'DP5 CONFIGURATION END', 0),
			getSectionRange('DPP STATUS', 'DPP STATUS END', 0),
		];
	});

	test('parses the DPPMCA spectrum fixture', async function () {
		assert.ok(result.nodes);
		assert.strictEqual(result.language, 'dppmca');
		assert.strictEqual(result.diagnostics.length, 0);

		const scanData = result.nodes.find(node => node.type === 'scanData');
		assert.ok(scanData);
		assert.strictEqual(scanData.subtype, 'serial');
		assert.deepStrictEqual(scanData.headers, ['count']);
		assert.strictEqual(scanData.data.length, 1);
		assert.strictEqual(scanData.data[0].length, 2048);
		assert.deepStrictEqual(scanData.data[0].slice(11, 15), [0, 315, 444, 479]);
		assert.strictEqual(scanData.data[0][2047], 0);
	});

	test('creates folding ranges for DPPMCA sections', async function () {
		assert.ok(result.foldingRanges);
		assert.deepStrictEqual(
			result.foldingRanges.map(range => [range.start, range.end]),
			expectedBlocks.map(({ start, end }) => [start, end]),
		);
	});

	test('creates document symbols for DPPMCA sections', async function () {
		assert.ok(result.documentSymbols);

		assert.deepStrictEqual(result.documentSymbols.map(symbol => ({
			name: symbol.name,
			kind: symbol.kind,
			range: rangeToArray(symbol.range),
			selectionRange: rangeToArray(symbol.selectionRange),
		})), expectedBlocks.map(({ name, start, end }) => ({
			name,
			kind: vscode.SymbolKind.Object,
			range: [start, 0, end, lines[end].length],
			selectionRange: [start, 0, start, lines[start].length],
		})));
	});
});
