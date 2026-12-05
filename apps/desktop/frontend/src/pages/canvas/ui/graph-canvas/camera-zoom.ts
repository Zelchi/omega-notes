import type { View } from "./types";

export const minCameraScale = 0.55;
export const maxCameraScale = 1.5;

export const zoomCameraView = (
	view: View,
	requestedScale: number,
	anchorX: number,
	anchorY: number,
): View => {
	const scale = Math.max(minCameraScale, Math.min(maxCameraScale, requestedScale));
	const worldX = (anchorX - view.x) / view.scale;
	const worldY = (anchorY - view.y) / view.scale;
	return { x: anchorX - worldX * scale, y: anchorY - worldY * scale, scale };
};
