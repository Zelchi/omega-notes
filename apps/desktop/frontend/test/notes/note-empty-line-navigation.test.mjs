import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { targetEmptyLineOffset } from '../../src/pages/notes/ui/note-text-node/empty-line-navigation.ts';

const table = (start, end, beforeTable = false) => ({
	start, end, beforeTable, format: { block: { kind: 'table' } },
});

test('arrow keys move between empty paragraphs in both directions', () => {
	assert.equal(targetEmptyLineOffset('ab\n\ncd', 3, true, []), 2);
	assert.equal(targetEmptyLineOffset('ab\n\ncd', 3, false, []), 4);
});

test('non-empty paragraphs and the first/last paragraph edges do not move', () => {
	assert.equal(targetEmptyLineOffset('ab\ncd', 4, false, []), undefined);
	assert.equal(targetEmptyLineOffset('\ncd', 0, true, []), undefined);
	assert.equal(targetEmptyLineOffset('ab\n', 3, false, []), undefined);
});

test('a table blocks the move unless the target is the table boundary', () => {
	assert.equal(targetEmptyLineOffset('x\n\n| A |\n| --- |', 2, false, [table(3, 9)]), undefined);
	assert.equal(targetEmptyLineOffset('x\n\n| A |\n| --- |', 2, false, [table(3, 9), table(3, 3, true)]), 3);
});
