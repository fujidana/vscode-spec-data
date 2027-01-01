import * as assert from 'assert';

import { parseSpecScanCommand } from '../parsers/spec-data';

suite('spec scan parameter parser', function () {
	const testCases = [
		{
			code: 'ascan  hbth 0.999999 -1  60 0.1',
			expected: {
				macro: 'ascan',
				raw: 'ascan  hbth 0.999999 -1  60 0.1',
				axes: [{ motor: 'hbth', start: 0.999999, finish: -1 }],
				interval: 60,
				time: 0.1,
			},
		},
		{
			code: 'a2scan  mr1x 2.4765 -1.5235  mr2x 0.3045 4.3045  40 0.1',
			expected: {
				macro: 'ascan',
				raw: 'a2scan  mr1x 2.4765 -1.5235  mr2x 0.3045 4.3045  40 0.1',
				axes: [
					{ motor: 'mr1x', start: 2.4765, finish: -1.5235 },
					{ motor: 'mr2x', start: 0.3045, finish: 4.3045 },
				],
				interval: 40,
				time: 0.1,
			},
		},
		{
			code: 'mesh nx 82.6 90.6 16 nz 123.62 131.62 16  0.2',
			expected: {
				macro: 'mesh',
				raw: 'mesh nx 82.6 90.6 16 nz 123.62 131.62 16  0.2',
				axes: [
					{ motor: 'nx', start: 82.6, finish: 90.6, interval: 16 },
					{ motor: 'nz', start: 123.62, finish: 131.62, interval: 16 },
				],
				time: 0.2,
			},
		},
	];

	for (const { code, expected } of testCases) {
		test(`parses "${code}"`, () => {
			assert.deepStrictEqual(parseSpecScanCommand(code), expected);
		});
	}
});
