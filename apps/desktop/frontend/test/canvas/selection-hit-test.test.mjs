import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import {
	selectionBoxRect, selectionHitIds, selectionScreenRect, selectionWorldRect,
} from '../../src/pages/canvas/ui/graph-canvas/selection-hit-test.ts';

test('the selection rectangle normalizes the drag direction', () => {
	assert.deepEqual(selectionScreenRect(10, 10, 50, 40), { left: 10, top: 10, right: 50, bottom: 40 });
	assert.deepEqual(selectionScreenRect(50, 40, 10, 10), { left: 10, top: 10, right: 50, bottom: 40 });
});

test('the selection box and the world rectangle follow the board and the camera', () => {
	const rect = selectionScreenRect(30, 30, 70, 60);
	assert.deepEqual(selectionBoxRect(rect, 4, 6), { x: 26, y: 24, width: 40, height: 30 });
	assert.deepEqual(selectionWorldRect(rect, 4, 6, 10, 20, 2), { left: 8, top: 2, right: 28, bottom: 17 });
});

test('hit testing selects intersecting notes and supports additive selection', () => {
	const bounds = [
		{ id: 'a', left: 0, top: 0, right: 10, bottom: 10 },
		{ id: 'b', left: 20, top: 20, right: 30, bottom: 30 },
	];
	const world = { left: 5, top: 5, right: 15, bottom: 15 };
	assert.deepEqual([...selectionHitIds(bounds, world, false, new Set())], ['a']);
	assert.deepEqual([...selectionHitIds(bounds, world, true, new Set(['b']))], ['b', 'a']);
	assert.deepEqual([...selectionHitIds(bounds, { left: 100, top: 100, right: 110, bottom: 110 }, false, new Set())], []);
});
