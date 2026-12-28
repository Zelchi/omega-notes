import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import {
	tableBlockRange, tableDeleteRange, tableExitTarget,
} from '../../src/pages/notes/ui/note-text-node/table-editing.ts';

const block = { sourceLine: 1, text: '| A |\n| --- |' };

test('a table block is located by its source line and validated against the text', () => {
	assert.deepEqual(tableBlockRange('x\n| A |\n| --- |', block), { start: 2, end: 15 });
	assert.equal(tableBlockRange('x\n| B |\n| --- |', block), undefined);
	assert.equal(tableBlockRange('x', { ...block, sourceLine: 3 }), undefined);
});

test('deleting a table also consumes a trailing newline', () => {
	assert.deepEqual(tableDeleteRange('x\n| A |\n| --- |', block), { start: 2, end: 15 });
	assert.deepEqual(tableDeleteRange('x\n| A |\n| --- |\nnext', block), { start: 2, end: 16 });
});

test('exiting a table after its last line skips a trailing newline or appends one', () => {
	assert.deepEqual(tableExitTarget('x\n| A |\n| --- |\n', block, true), { offset: 16, prependNewline: false, appendNewline: false });
	assert.deepEqual(tableExitTarget('x\n| A |\n| --- |', block, true), { offset: 16, prependNewline: false, appendNewline: true });
});

test('exiting a table before its first line lands on the previous character or prepends a newline', () => {
	assert.deepEqual(tableExitTarget('x\n| A |\n| --- |', block, false), { offset: 1, prependNewline: false, appendNewline: false });
	assert.deepEqual(tableExitTarget('| A |\n| --- |', { ...block, sourceLine: 0 }, false), { offset: 0, prependNewline: true, appendNewline: false });
});
