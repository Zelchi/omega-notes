import assert from 'node:assert/strict';
import { test } from '../support/bun-test.mjs';
import { maxCameraScale, minCameraScale, zoomCameraView } from '../../src/pages/canvas/ui/graph-canvas/camera-zoom.ts';

const closeTo = (actual, expected) =>
	assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} não é ~${expected}`);

test('zooming keeps the world point under the anchor', () => {
	const first = zoomCameraView({ x: 0, y: 0, scale: 1 }, 1.2, 100, 50);
	closeTo(first.x, -20);
	closeTo(first.y, -10);
	closeTo(first.scale, 1.2);

	const second = zoomCameraView({ x: 10, y: 20, scale: 1 }, 1.2, 60, 70);
	closeTo(second.x, 0);
	closeTo(second.y, 10);
	closeTo(second.scale, 1.2);
});

test('the requested scale is clamped to the supported range', () => {
	assert.equal(zoomCameraView({ x: 0, y: 0, scale: 1 }, 3, 100, 50).scale, maxCameraScale);
	assert.equal(zoomCameraView({ x: 0, y: 0, scale: 1 }, 0.1, 100, 50).scale, minCameraScale);
	closeTo(zoomCameraView({ x: 0, y: 0, scale: 1 }, 0.1, 100, 50).x, 45);
});
