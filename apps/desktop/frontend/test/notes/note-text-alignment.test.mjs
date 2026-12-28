import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import {
	paragraphIndexAt, paragraphStarts, remapParagraphAlignments,
} from '../../src/entities/note/model/text-alignment.ts';

test('paragraph starts include the first paragraph and every line after a newline', () => {
	assert.deepEqual(paragraphStarts(''), [0]);
	assert.deepEqual(paragraphStarts('a\nb\nc'), [0, 2, 4]);
	assert.deepEqual(paragraphStarts('a\n\nb'), [0, 2, 3]);
});

test('paragraph index resolves offsets to the containing paragraph', () => {
	const starts = paragraphStarts('a\nb\nc');
	assert.equal(paragraphIndexAt(starts, 0), 0);
	assert.equal(paragraphIndexAt(starts, 1), 0);
	assert.equal(paragraphIndexAt(starts, 2), 1);
	assert.equal(paragraphIndexAt(starts, 3), 1);
	assert.equal(paragraphIndexAt(starts, 4), 2);
});

test('alignments keep one entry per paragraph when the paragraph count is unchanged', () => {
	assert.deepEqual(remapParagraphAlignments('a\nb', 'x\ny', ['left', 'right'], 'center'), ['left', 'right']);
	assert.deepEqual(remapParagraphAlignments('a\nb', 'x\ny', undefined, 'center'), undefined);
});

test('inserting a paragraph maps the new paragraph to the following alignment', () => {
	assert.deepEqual(
		remapParagraphAlignments('a\nb', 'a\n\nb', ['left', 'right'], 'center', { start: 2, end: 2, length: 1 }),
		['left', 'right', 'right'],
	);
});

test('deleting a paragraph drops its alignment', () => {
	assert.deepEqual(
		remapParagraphAlignments('a\n\nb', 'a\nb', ['left', 'right', 'center'], 'center', { start: 2, end: 3, length: 0 }),
		['left', 'right'],
	);
});
