import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { hitsImageMargin, IMAGE_TEXT_MARGIN } from '../../src/pages/notes/ui/note-text-node/image-adjacency.ts';

const image = { type: 'image', id: 'e', x: 100, y: 100, width: 200, height: 50, imageId: 'img' };

test('a pointer inside the image or within the margin is an image hit', () => {
	assert.equal(hitsImageMargin([image], 100, 100), true);
	assert.equal(hitsImageMargin([image], 150, 120), true);
	assert.equal(hitsImageMargin([image], 100 - IMAGE_TEXT_MARGIN, 100), true);
	assert.equal(hitsImageMargin([image], 100 + 200 + IMAGE_TEXT_MARGIN, 100), true);
	assert.equal(hitsImageMargin([image], 100, 100 + 50 + IMAGE_TEXT_MARGIN), true);
});

test('a pointer beyond the margin is not an image hit', () => {
	assert.equal(hitsImageMargin([image], 100 - IMAGE_TEXT_MARGIN - 1, 100), false);
	assert.equal(hitsImageMargin([image], 100 + 200 + IMAGE_TEXT_MARGIN + 1, 100), false);
	assert.equal(hitsImageMargin([image], 100, 100 - IMAGE_TEXT_MARGIN - 1), false);
	assert.equal(hitsImageMargin([image], 100, 100 + 50 + IMAGE_TEXT_MARGIN + 1), false);
	assert.equal(hitsImageMargin([image], 0, 0), false);
	assert.equal(hitsImageMargin([], 150, 120), false);
});
