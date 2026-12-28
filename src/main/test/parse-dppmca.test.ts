import * as assert from 'assert';
import * as vscode from 'vscode';

import { parseDppmcaContent } from '../parsers/dppmca';
import type { RawParseResult, TableDataNode } from '../parser';
import { getFixtureFileContent, rangeToArray } from './util';

suite('DPPMCA parser', function () {
	let result: RawParseResult;
	let lines: string[];
	let expectedBlocks: { name: string, start: number, end: number }[];

	suiteSetup('loads a fixture file and prepares the test data', async function () {
		const extension = vscode.extensions.getExtension('fujidana.spec-data')!;
		assert.ok(extension, 'Extension is not installed');

		const content = await getFixtureFileContent('dppmca_ok_01.mca');
		result = parseDppmcaContent(content);
		lines = content.split(/\r?\n/);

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

	test('parses table blocks from the DPPMCA fixture', function () {
		assert.ok(result.nodes);
		const tables = result.nodes.filter((node): node is TableDataNode => node.type === 'tableData');
		assert.deepStrictEqual(tables.map(table => table.kind), [
			'PMCA SPECTRUM',
			'CALIBRATION',
			'ROI',
			'DP5 CONFIGURATION',
			'DPP STATUS',
		]);

		const spectrum = tables[0];
		assert.ok(spectrum);
		assert.strictEqual(spectrum.keyIndex, 0);
		assert.deepStrictEqual(spectrum.values.map(column => column.slice(0, 3)), [
			['TAG', 'DESCRIPTION', 'GAIN'],
			['live_data', '', '3'],
		]);

		const calibration = tables[1];
		assert.ok(calibration);
		assert.strictEqual(calibration.keyIndex, -1);
		assert.deepStrictEqual(calibration.headers, ['LABEL', 'Channel']);
		assert.deepStrictEqual(calibration.values, [
			[267.86, 579.95, 734.64, 837.26],
			[8.0463, 17.48, 22.163, 25.271],
		]);

		const roi = tables[2];
		assert.ok(roi);
		assert.deepStrictEqual(roi.values, [[387], [388]]);

		const configuration = tables[3];
		assert.ok(configuration);
		assert.strictEqual(configuration.keyIndex, 0);
		assert.deepStrictEqual(configuration.values.map(column => column.slice(0, 2)), [
			['RESC', 'CLCK'],
			['?', '80'],
			['Reset Configuration', '20MHz/80MHz'],
		]);

		const status = tables[4];
		assert.ok(status);
		assert.strictEqual(status.keyIndex, 0);
		assert.deepStrictEqual([status.values[0][2], status.values[1][2]], ['Firmware', '6.09  Build:  1']);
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
