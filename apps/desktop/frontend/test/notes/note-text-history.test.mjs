import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { createTextHistory, invalidateHistoryForExternalText } from '../../src/features/undo-note-edit/model/text-history.ts';

const state = (text, start = text.length, end = start) => ({ text, selection: { start, end }, scrollTop: 0 });

test('recording identical content is ignored and undo returns the previous state', () => {
	const history = createTextHistory();
	assert.equal(history.undo(), undefined);

	history.record(state('a', 1), state('a', 1));
	assert.equal(history.undo(), undefined);

	history.record(state('a', 1), state('ab', 2));
	assert.deepEqual(history.undo(), state('a', 1));
	assert.deepEqual(history.redo(), state('ab', 2));
});

test('consecutive typing of the same kind groups into one undo step', () => {
	const history = createTextHistory();
	const before = state('a', 1);
	history.record(before, state('ab', 2), 'insertText');
	history.record(state('ab', 2), state('abc', 3), 'insertText');

	assert.deepEqual(history.undo(), before);
});

test('a new record clears the redo branch', () => {
	const history = createTextHistory();
	history.record(state('a', 1), state('ab', 2));
	history.undo();
	history.record(state('a', 1), state('ac', 2));
	assert.equal(history.redo(), undefined);
});

test('history keeps at most one hundred entries', () => {
	const history = createTextHistory();
	for (let index = 0; index < 101; index += 1) history.record(state(`t${index}`), state(`u${index}`));
	let last;
	for (let index = 0; index < 100; index += 1) last = history.undo();
	assert.deepEqual(last, state('t1'));
	assert.equal(history.undo(), undefined);
});

test('external text invalidates the history only when it differs from the draft', () => {
	const history = createTextHistory();
	let cleared = 0;
	const tracked = { clear: () => { cleared += 1; } };
	assert.equal(invalidateHistoryForExternalText(tracked, 'same', 'same', () => {}), false);
	assert.equal(cleared, 0);
	assert.equal(invalidateHistoryForExternalText(tracked, 'next', 'draft', () => {}), true);
	assert.equal(cleared, 1);
});
