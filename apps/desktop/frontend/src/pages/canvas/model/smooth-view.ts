import type { View } from "./graph";

export const VIEW_ZOOM_ANIMATION_MS = 180;

const prefersReducedMotion = (): boolean =>
	typeof window !== "undefined"
	&& typeof window.matchMedia === "function"
	&& window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const viewAtScale = (
	view: View,
	scale: number,
	anchorX: number,
	anchorY: number,
	minScale: number,
	maxScale: number,
): View => {
	const nextScale = Math.max(minScale, Math.min(maxScale, scale));
	const worldX = (anchorX - view.x) / view.scale;
	const worldY = (anchorY - view.y) / view.scale;
	return {
		x: anchorX - worldX * nextScale,
		y: anchorY - worldY * nextScale,
		scale: nextScale,
	};
};

export const createViewZoomController = (options: {
	getView: () => View;
	applyView: (view: View) => void;
	minScale: number;
	maxScale: number;
	onSettled?: () => void;
	durationMs?: number;
}) => {
	const duration = options.durationMs ?? VIEW_ZOOM_ANIMATION_MS;
	let frame: number | null = null;
	let destination: View | null = null;

	const cancel = (): void => {
		if (frame !== null) {
			cancelAnimationFrame(frame);
			frame = null;
		}
		destination = null;
	};

	const complete = (): void => {
		if (frame === null) return;
		const final = destination;
		cancel();
		if (!final) return;
		options.applyView(final);
		options.onSettled?.();
	};

	const animateTo = (requestedScale: number, anchorX: number, anchorY: number): void => {
		const from = options.getView();
		const to = viewAtScale(from, requestedScale, anchorX, anchorY, options.minScale, options.maxScale);
		if (frame !== null) {
			cancelAnimationFrame(frame);
			frame = null;
			destination = null;
		}
		if (Math.abs(to.scale - from.scale) < 0.0001 || prefersReducedMotion()) {
			options.applyView(to);
			options.onSettled?.();
			return;
		}
		destination = to;
		const startedAt = performance.now();
		const tick = (now: number) => {
			const progress = Math.min(1, Math.max(0, (now - startedAt) / duration));
			const eased = 1 - Math.pow(1 - progress, 3);
			options.applyView({
				x: from.x + (to.x - from.x) * eased,
				y: from.y + (to.y - from.y) * eased,
				scale: from.scale + (to.scale - from.scale) * eased,
			});
			if (progress < 1) {
				frame = requestAnimationFrame(tick);
			} else {
				frame = null;
				destination = null;
				options.onSettled?.();
			}
		};
		frame = requestAnimationFrame(tick);
	};

	const targetScale = (): number => destination?.scale ?? options.getView().scale;

	return {
		zoomTo: (scale: number, anchorX: number, anchorY: number) => animateTo(scale, anchorX, anchorY),
		zoomBy: (delta: number, anchorX: number, anchorY: number) => animateTo(targetScale() + delta, anchorX, anchorY),
		zoomByFactor: (factor: number, anchorX: number, anchorY: number) => animateTo(targetScale() * factor, anchorX, anchorY),
		complete,
		cancel,
	};
};
