import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import {
	consumeBracketDeletion, decideBracketKey, detectBracketDeletion, LINK_BRACKET_INTERVAL, unwrapLinkBrackets,
} from '../../src/pages/notes/ui/note-text-node/link-brackets.ts';

test('backspace and delete detect a bracket that can be undone at the caret', () => {
	assert.deepEqual(detectBracketDeletion('abc[[x]]def', { start: 5, end: 5 }, 'Backspace'), {
		key: 'Backspace', offset: 4, start: 3, close: 5, text: 'abc[x]]def',
	});
	assert.deepEqual(detectBracketDeletion('abc[[x]]def', { start: 3, end: 3 }, 'Delete'), {
		key: 'Delete', offset: 3, start: 3, close: 5, text: 'abc[x]]def',
	});
	assert.equal(detectBracketDeletion('abc', { start: 2, end: 2 }, 'Backspace'), undefined);
	assert.equal(detectBracketDeletion('abc[[x]]def', { start: 6, end: 6 }, 'Backspace'), undefined);
});

test('repeating the same deletion removes the link brackets and keeps the body', () => {
	const previous = { key: 'Backspace', offset: 4, start: 3, close: 5, text: 'abc[x]]def' };
	assert.deepEqual(consumeBracketDeletion('abc[x]]def', { start: 4, end: 4 }, 'Backspace', previous), {
		replacement: 'x', range: { start: 3, end: 7 }, caret: 0,
	});
	assert.equal(consumeBracketDeletion('abc[x]]def', { start: 4, end: 4 }, 'Delete', previous), undefined);
	assert.equal(consumeBracketDeletion('abc[x]]def', { start: 4, end: 5 }, 'Backspace', previous), undefined);
	assert.equal(consumeBracketDeletion('abc[x]]deX', { start: 4, end: 4 }, 'Backspace', previous), undefined);
});

test('deleting an opening bracket pair unwraps the link and keeps the body', () => {
	assert.deepEqual(unwrapLinkBrackets('a[[x]]b', { start: 1, end: 3 }), {
		replacement: 'x', range: { start: 1, end: 6 }, caret: 0,
	});
	assert.equal(unwrapLinkBrackets('a[[x]]b', { start: 0, end: 2 }), undefined);
	assert.equal(unwrapLinkBrackets('a[[x', { start: 1, end: 3 }), undefined);
});

test('the second bracket closes the wrap within the interval and records the first one otherwise', () => {
	assert.deepEqual(decideBracketKey('abc', { start: 2, end: 2 }, undefined, 1000), {
		kind: 'record', state: { time: 1000, offset: 3 },
	});
	assert.deepEqual(decideBracketKey('a[', { start: 2, end: 2 }, { time: 900, offset: 2 }, 1000), {
		kind: 'wrap', body: '', closing: ']]', caret: 1, paragraphAlignments: undefined,
	});
	assert.deepEqual(decideBracketKey('a[]]', { start: 2, end: 2 }, { time: 900, offset: 2 }, 1000), {
		kind: 'wrap', body: '', closing: '', caret: 1, paragraphAlignments: undefined,
	});
	assert.deepEqual(decideBracketKey('a[', { start: 2, end: 2 }, { time: 800, offset: 2 }, 1000 + LINK_BRACKET_INTERVAL), {
		kind: 'record', state: { time: 1000 + LINK_BRACKET_INTERVAL, offset: 3 },
	});
	assert.deepEqual(decideBracketKey('ab', { start: 2, end: 2 }, { time: 900, offset: 2 }, 1000), {
		kind: 'record', state: { time: 1000, offset: 3 },
	});
});

test('wrapping a selection records the selection and restores it when the second bracket arrives', () => {
	const recorded = decideBracketKey('abcdef', { start: 2, end: 5 }, undefined, 1000, ['left']);
	assert.deepEqual(recorded, {
		kind: 'record',
		state: {
			time: 1000, offset: 3, selectedText: 'cde', expectedText: 'ab[f', paragraphAlignments: ['left'],
		},
	});
	assert.deepEqual(
		decideBracketKey('ab[f', { start: 3, end: 3 }, recorded.state, 1100),
		{ kind: 'wrap', body: 'cde', closing: ']]', caret: 4, paragraphAlignments: ['left'] },
	);
});
