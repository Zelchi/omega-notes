import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { indentSelection } from '../../src/features/format-text/model/indentation.ts';

test('a collapsed caret inserts four spaces and moves with the indent', () => {
	assert.deepEqual(indentSelection('hello', { start: 2, end: 2 }), {
		text: 'he    llo', selection: { start: 6, end: 6 },
		change: { start: 2, end: 2, length: 4 }, replacement: '    ',
	});
});

test('a selection indents every covered line and remaps the selection', () => {
	assert.deepEqual(indentSelection('ab\ncd\nef', { start: 1, end: 4 }), {
		text: '    ab\n    cd\nef', selection: { start: 5, end: 12 },
		change: { start: 0, end: 5, length: 13 }, replacement: '    ab\n    cd',
	});
});

test('a selection ending on a newline keeps the next line untouched', () => {
	assert.deepEqual(indentSelection('ab\ncd', { start: 1, end: 3 }), {
		text: '    ab\ncd', selection: { start: 5, end: 7 },
		change: { start: 0, end: 2, length: 6 }, replacement: '    ab',
	});
});

test('shift removes a tab or up to four leading spaces', () => {
	assert.deepEqual(indentSelection('\tab', { start: 0, end: 4 }, true), {
		text: 'ab', selection: { start: 0, end: 2 },
		change: { start: 0, end: 3, length: 2 }, replacement: 'ab',
	});
	assert.deepEqual(indentSelection('    ab', { start: 0, end: 6 }, true), {
		text: 'ab', selection: { start: 0, end: 2 },
		change: { start: 0, end: 6, length: 2 }, replacement: 'ab',
	});
	assert.deepEqual(indentSelection('  ab', { start: 0, end: 4 }, true), {
		text: 'ab', selection: { start: 0, end: 2 },
		change: { start: 0, end: 4, length: 2 }, replacement: 'ab',
	});
});

test('offsets beyond the text clamp to the end', () => {
	assert.deepEqual(indentSelection('abc', { start: 9, end: 9 }), {
		text: 'abc    ', selection: { start: 7, end: 7 },
		change: { start: 3, end: 3, length: 4 }, replacement: '    ',
	});
});
