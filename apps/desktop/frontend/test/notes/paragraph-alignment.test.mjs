import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { alignParagraphSelection, selectionAlignment } from '../../src/features/align-text/model/paragraph-alignment.ts';

const element = {
	text: 'a\nb\nc',
	alignment: 'left',
	paragraphAlignments: ['left', 'center', 'left'],
};

test('selection alignment returns the shared alignment or undefined for mixed paragraphs', () => {
	assert.equal(selectionAlignment(element, { start: 0, end: 1 }), 'left');
	assert.equal(selectionAlignment(element, { start: 2, end: 2 }), 'center');
	assert.equal(selectionAlignment(element, { start: 0, end: 4 }), undefined);
});

test('selection alignment falls back to the element alignment without paragraph overrides', () => {
	assert.equal(selectionAlignment({ text: 'a\nb', alignment: 'justify' }, { start: 0, end: 3 }), 'justify');
});

test('aligning a selection rewrites only the covered paragraphs', () => {
	assert.deepEqual(
		alignParagraphSelection(element, { start: 2, end: 6 }, 'center').paragraphAlignments,
		['left', 'center', 'center'],
	);
	assert.deepEqual(
		alignParagraphSelection({ text: 'a\nb\nc', alignment: 'left' }, { start: 0, end: 4 }, 'center').paragraphAlignments,
		['center', 'center', 'left'],
	);
});
