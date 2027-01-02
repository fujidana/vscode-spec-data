import * as assert from 'assert';

import { parseSpecDataContent } from '../parsers/spec-data';

suite('spec-data parser unit tests', () => {
	test('normalizes scan data rows to the header column count', function () {
		const result = parseSpecDataContent('#S 0 test\n#N 2\n#L first  second\n1\n2 3\n\n');
		assert.ok(result.nodes);

		const scanData = result.nodes.find(node => node.type === 'scanData');
		assert.ok(scanData);
		assert.deepStrictEqual(scanData.data, [[1, 2], [null, 3]]);
		assert.strictEqual(result.diagnostics.length, 1);
		assert.strictEqual(result.diagnostics[0].range.start.line, 3);
	});
});
