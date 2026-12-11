import * as assert from 'assert';
import * as vscode from 'vscode';
import { parseChiplotContent } from '../parser';
import { getFixtureFileContent } from './util';

suite('Chiplot parser', () => {
	suiteSetup(() => {
		const extension = vscode.extensions.getExtension('fujidana.spec-data')!;
		assert.ok(extension, 'Extension is not installed');
	});

	test('parses the basic two-column Chiplot fixture', async function () {
		const content = await getFixtureFileContent('chiplot-ok-01-2col.chi');
		const result = parseChiplotContent(content);
		assert.ok(result.nodes);
		assert.strictEqual(result.diagnostics.length, 0);

		const fileNode = result.nodes.find(node => node.type === 'file');
		assert.deepStrictEqual(fileNode, {
			type: 'file',
			lineStart: 0,
			lineEnd: 0,
			value: 'Z:\\ok\\two-columns.tif: Q-Space Scan',
		});

		const scanData = result.nodes.find(node => node.type === 'scanData');
		assert.ok(scanData);
		assert.strictEqual(scanData.subtype, 'serial');
		assert.deepStrictEqual(scanData.headers, ['Q (Inverse Nanometres)', 'Intensity']);
		assert.deepStrictEqual(scanData.data.map(series => [
			series[0],
			series[series.length - 1],
		]), [
			[0.0010573836, 0.59953648],
			[0, 2.4946043],
		]);
		assert.strictEqual(scanData.data[0].length, 284);
	});

	test('parses the extended three-column Chiplot fixture', async function () {
		const content = await getFixtureFileContent('chiplot-ok-02-3col.chi');
		const result = parseChiplotContent(content);
		assert.ok(result.nodes);
		assert.strictEqual(result.diagnostics.length, 0);

		const scanData = result.nodes.find(node => node.type === 'scanData');
		assert.ok(scanData);
		assert.strictEqual(scanData.subtype, 'serial');
		assert.deepStrictEqual(scanData.headers, ['Q (Inverse Nanometres)', 'Intensity', 'Error']);
		assert.deepStrictEqual(scanData.data.map(series => [
			series[0],
			series[series.length - 1],
		]), [
			[1, 10],
			[2, 11],
			[0.3, 1.2],
		]);
		assert.deepStrictEqual(scanData.data.map(series => series.length), [10, 10, 10]);
	});

	test('reports warnings for Chiplot data row count issues', async function () {
		const cases = [
			{
				fixtureName: 'chiplot-warn-01-data-length-mismatch.chi',
				message: 'Value not equal to number of rows in the following data block (4).',
				range: [3, 8, 3, 9],
				dataRowCount: 4,
			},
			{
				fixtureName: 'chiplot-warn-02-missing-data-length.chi',
				message: 'Data row count is not found.',
				range: [3, 0, 3, 8],
				dataRowCount: 5,
			},
			{
				fixtureName: 'chiplot-warn-03-malformed-data-length.chi',
				message: 'Invalid data row count.',
				range: [3, 8, 3, 10],
				dataRowCount: 5,
			},
		];

		for (const testCase of cases) {
			const content = await getFixtureFileContent(testCase.fixtureName);
			const result = parseChiplotContent(content);

			assert.ok(result.nodes, testCase.fixtureName);
			assert.strictEqual(result.diagnostics.length, 1, testCase.fixtureName);
			const [diagnostic] = result.diagnostics;
			assert.strictEqual(diagnostic.message, testCase.message, testCase.fixtureName);
			assert.strictEqual(diagnostic.severity, vscode.DiagnosticSeverity.Warning, testCase.fixtureName);
			assert.deepStrictEqual([
				diagnostic.range.start.line,
				diagnostic.range.start.character,
				diagnostic.range.end.line,
				diagnostic.range.end.character,
			], testCase.range, testCase.fixtureName);

			const scanData = result.nodes.find(node => node.type === 'scanData');
			assert.ok(scanData, testCase.fixtureName);
			assert.strictEqual(scanData.data[0].length, testCase.dataRowCount, testCase.fixtureName);
		}
	});

	test('reports warnings for Chiplot column count mismatches', async function () {
		const content = await getFixtureFileContent('chiplot-warn-04-mismatched-row-number.chi');
		const result = parseChiplotContent(content);

		assert.ok(result.nodes);
		assert.strictEqual(result.diagnostics.length, 2);
		assert.deepStrictEqual(result.diagnostics.map(diagnostic => ({
			message: diagnostic.message,
			severity: diagnostic.severity,
			range: [
				diagnostic.range.start.line,
				diagnostic.range.start.character,
				diagnostic.range.end.line,
				diagnostic.range.end.character,
			],
		})), [
			{
				message: 'Expected 2 columns but found 3.',
				severity: vscode.DiagnosticSeverity.Warning,
				range: [6, 0, 6, 7],
			},
			{
				message: 'Expected 2 columns but found 1.',
				severity: vscode.DiagnosticSeverity.Warning,
				range: [12, 0, 12, 3],
			},
		]);

		const scanData = result.nodes.find(node => node.type === 'scanData');
		assert.ok(scanData);
		assert.deepStrictEqual(scanData.data.map(series => series.length), [10, 10]);
	});

	test('reports diagnostics for invalid Chiplot fixtures', async function () {
		const cases = [
			{
				fixtureName: 'chiplot-error-01-few-lines.chi',
				message: 'Too few lines.',
				severity: vscode.DiagnosticSeverity.Error,
				range: [0, 0, 0, 0],
			},
			{
				fixtureName: 'chiplot-error-02-few-columns.chi',
				message: 'Too few columns.',
				severity: vscode.DiagnosticSeverity.Error,
				range: [4, 0, 4, 2],
			},
		];

		for (const testCase of cases) {
			const content = await getFixtureFileContent(testCase.fixtureName);
			const result = parseChiplotContent(content);

			assert.strictEqual(result.diagnostics.length, 1, testCase.fixtureName);
			const [diagnostic] = result.diagnostics;
			assert.strictEqual(diagnostic.message, testCase.message, testCase.fixtureName);
			assert.strictEqual(diagnostic.severity, testCase.severity, testCase.fixtureName);
			assert.deepStrictEqual([
				diagnostic.range.start.line,
				diagnostic.range.start.character,
				diagnostic.range.end.line,
				diagnostic.range.end.character,
			], testCase.range, testCase.fixtureName);
			assert.strictEqual(result.nodes, undefined, testCase.fixtureName);
		}
	});
});
