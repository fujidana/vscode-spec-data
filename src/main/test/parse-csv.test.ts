import * as assert from 'assert';

import { parseCsvContent } from '../parsers/csv';
import { getFixtureFileContent } from './util';

suite('CSV parser', () => {
	const fixtures = [
		{ name: 'csv-column_ok_01.tsv', format: 'tab-separated' },
		{ name: 'csv-column_ok_02.csv', format: 'comma-separated' },
	] as const;

	for (const fixture of fixtures) {
		test(`parses the ${fixture.format} csv-column fixture`, async function () {
			const content = await getFixtureFileContent(fixture.name);
			const result = parseCsvContent(content, 'csv-column');
			assert.ok(result.nodes);
			assert.strictEqual(result.language, 'csv-column');
			assert.strictEqual(result.diagnostics.length, 0);

			const scanData = result.nodes.filter(node => node.type === 'scanData');
			assert.strictEqual(scanData.length, 3);

			const [first, second, third] = scanData;
			assert.ok(first);
			assert.strictEqual(first.subtype, 'matrix-yx');
			assert.deepStrictEqual(first.headers, ['Line', 'Power', 'Sqrt', 'Log']);
			assert.deepStrictEqual(first.data, [
				[0, 1, 2, 3, 4, 5],
				[1, 2, 4, 8, 16, 32],
				[1, 1, 1.414, 1.732, 2, 2.236],
				[NaN, 0, 0.301, 0.4771, 0.6021, 0.699],
			]);

			assert.ok(second);
			assert.strictEqual(second.subtype, 'matrix-yx');
			assert.deepStrictEqual(second.headers, ['X', 'Y', 'Z']);
			assert.deepStrictEqual(second.data, [
				[0, 1, 2, 0, 1, 2, 0, 1, 2],
				[0, 0, 0, 1, 1, 1, 2, 2, 2],
				[0, 1, 2, 3, 4, 5, 6, 7, 8],
			]);

			assert.ok(third);
			assert.strictEqual(third.subtype, 'matrix-yx');
			assert.deepStrictEqual(third.headers, ['column 0', 'column 1', 'column 2']);
			assert.deepStrictEqual(third.data, [
				[0, 3, 6],
				[1, 4, 7],
				[2, 5, 8],
			]);
		});
	}
});
