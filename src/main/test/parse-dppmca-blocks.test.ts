import * as assert from 'assert';

import { parseDppmcaContent } from '../parsers/dppmca';
import type { TableDataNode } from '../parser';
import { rangeToArray } from './util';

suite('DPPMCA block parsing', function () {
	test('closes DATA blocks with bare and matching named END headers', function () {
		for (const endHeader of ['<<END>>', '<<DATA END>>']) {
			const parsed = parseDppmcaContent(`<<DATA>>\n42\n${endHeader}`);
			assert.strictEqual(parsed.diagnostics.length, 0, endHeader);
			assert.ok(parsed.nodes, endHeader);
			const data = parsed.nodes.find(node => node.type === 'scanData');
			assert.ok(data, endHeader);
			assert.deepStrictEqual(data.data, [[42]], endHeader);
		}
	});

	test('does not recognize lowercase block headers', function () {
		const parsed = parseDppmcaContent('<<data>>\n42');
		assert.strictEqual(parsed.diagnostics.length, 0);
		assert.deepStrictEqual(parsed.nodes, []);
	});

	test('reports mismatched named END headers after closing the open block', function () {
		const parsed = parseDppmcaContent('<<DATA>>\n42\n<<ROI END>>');
		assert.strictEqual(parsed.diagnostics.length, 1);
		assert.deepStrictEqual(rangeToArray(parsed.diagnostics[0].range), [2, 0, 2, 11]);
		assert.ok(parsed.nodes);
		const data = parsed.nodes.find(node => node.type === 'scanData');
		assert.ok(data);
		assert.deepStrictEqual(data.data, [[42]]);
	});

	test('reports unclosed blocks with and without a trailing newline', function () {
		for (const text of ['<<DATA>>\n7', '<<DATA>>\n7\n']) {
			const parsed = parseDppmcaContent(text);
			assert.strictEqual(parsed.diagnostics.length, 1);
			assert.deepStrictEqual(rangeToArray(parsed.diagnostics[0].range), [0, 0, 0, 8]);
			assert.ok(parsed.nodes);
			const data = parsed.nodes.find(node => node.type === 'scanData');
			assert.ok(data);
			assert.deepStrictEqual(data.data, [[7]]);
		}
	});

	test('warns about malformed calibration entries and pads or truncates their columns', function () {
		const parsed = parseDppmcaContent('<<CALIBRATION>>\nLABEL - Channel\n1\n3 4 5\n<<END>>');
		assert.strictEqual(parsed.diagnostics.length, 2);
		assert.deepStrictEqual(parsed.diagnostics.map(diagnostic => rangeToArray(diagnostic.range)), [
			[2, 0, 2, 1],
			[3, 0, 3, 5],
		]);
		assert.ok(parsed.nodes);
		const calibration = parsed.nodes.find((node): node is TableDataNode => node.type === 'tableData' && node.kind === 'CALIBRATION');
		assert.ok(calibration);
		assert.deepStrictEqual(calibration.values, [[1, 3], [null, 4]]);
	});

	test('pads missing DPP status values with null and keeps parsing', function () {
		const parsed = parseDppmcaContent('<<DPP STATUS>>\nDevice Type: PX5\nMissing Value\n<<END>>');
		assert.strictEqual(parsed.diagnostics.length, 1);
		assert.deepStrictEqual(rangeToArray(parsed.diagnostics[0].range), [2, 0, 2, 13]);
		assert.ok(parsed.nodes);
		const status = parsed.nodes.find((node): node is TableDataNode => node.type === 'tableData' && node.kind === 'DPP STATUS');
		assert.ok(status);
		assert.deepStrictEqual(status.values, [
			['Device Type', 'Missing Value'],
			['PX5', null],
		]);
	});

	test('reports malformed DP5 configuration entries and keeps valid rows', function () {
		const parsed = parseDppmcaContent('<<DP5 CONFIGURATION>>\nBROKEN\nKEY=1; Description\n<<DP5 CONFIGURATION END>>');
		assert.strictEqual(parsed.diagnostics.length, 1);
		assert.deepStrictEqual(rangeToArray(parsed.diagnostics[0].range), [1, 0, 1, 6]);
		assert.ok(parsed.nodes);
		const configuration = parsed.nodes.find((node): node is TableDataNode => node.type === 'tableData' && node.kind === 'DP5 CONFIGURATION');
		assert.ok(configuration);
		assert.deepStrictEqual(configuration.values, [['KEY'], ['1'], ['Description']]);
	});

	test('reports unsupported blocks as unknown nodes', function () {
		const parsed = parseDppmcaContent('<<CUSTOM BLOCK>>\ncontent\n<<END>>');
		assert.strictEqual(parsed.diagnostics.length, 1);
		assert.deepStrictEqual(rangeToArray(parsed.diagnostics[0].range), [0, 0, 0, 16]);
		assert.ok(parsed.nodes);
		assert.deepStrictEqual(parsed.nodes.find(node => node.type === 'unclassified'), {
			type: 'unclassified',
			lineStart: 0,
			lineEnd: 2,
			kind: 'CUSTOM BLOCK',
			value: '',
		});
	});
});
