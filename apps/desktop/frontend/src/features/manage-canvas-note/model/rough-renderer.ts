import { getStroke } from "perfect-freehand";
import rough from "roughjs";
import type { Drawable, Options as RoughOptions } from "roughjs/bin/core";
import type Konva from "konva/lib/Core";
import { computeCanvasPointsBounds, type CanvasElement, type CanvasPoint } from "@/entities/note";

const roughGenerator = rough.generator();
const drawableCache = new Map<string, Drawable[]>();
const MAX_DRAWABLE_CACHE = 1600;

const setCache = (key: string, value: Drawable[]): void => {
	if (drawableCache.size >= MAX_DRAWABLE_CACHE) {
		const oldestKey = drawableCache.keys().next().value;
		if (oldestKey) drawableCache.delete(oldestKey);
	}
	drawableCache.set(key, value);
};

const pointsSignature = (points: readonly CanvasPoint[] | undefined): string =>
	points ? points.map(([px, py]) => `${Math.round(px * 10)}:${Math.round(py * 10)}`).join(";") : "";

const buildCacheKey = (element: CanvasElement): string =>
	[
		element.type,
		Math.round(element.width * 10),
		Math.round(element.height * 10),
		element.stroke,
		element.fill,
		element.strokeWidth,
		element.strokeStyle,
		element.fillStyle,
		element.roughness,
		element.seed,
		pointsSignature(element.points),
	].join("|");

const buildRoughOptions = (element: CanvasElement, seedOffset = 0): RoughOptions => ({
	seed: element.seed + seedOffset,
	stroke: element.stroke,
	strokeWidth: element.strokeWidth,
	roughness: element.roughness,
	bowing: Math.min(2, element.roughness * 0.75 + 0.3),
	fill: element.fill !== "transparent" ? element.fill : undefined,
	fillStyle: element.fillStyle === "dots" ? "dots" : element.fillStyle,
	fillWeight: Math.max(0.8, element.strokeWidth * 0.55),
	hachureGap: Math.max(4, element.strokeWidth * 3.2),
	curveFitting: 0.95,
});

const sampleQuadraticCurve = (
	start: CanvasPoint,
	control: CanvasPoint,
	end: CanvasPoint,
	steps = 24,
): CanvasPoint[] => {
	const points: CanvasPoint[] = [];
	for (let index = 0; index <= steps; index += 1) {
		const t = index / steps;
		const inverse = 1 - t;
		points.push([
			inverse * inverse * start[0] + 2 * inverse * t * control[0] + t * t * end[0],
			inverse * inverse * start[1] + 2 * inverse * t * control[1] + t * t * end[1],
		]);
	}
	return points;
};

const buildArrowHeadDrawables = (element: CanvasElement, points: readonly CanvasPoint[]): Drawable[] => {
	if (points.length < 2) return [];
	const end = points[points.length - 1];
	let prev = points[points.length - 2];
	for (let i = points.length - 2; i >= 0; i -= 1) {
		const candidate = points[i];
		if (Math.hypot(end[0] - candidate[0], end[1] - candidate[1]) > 1) {
			prev = candidate;
			break;
		}
	}

	const dx = end[0] - prev[0];
	const dy = end[1] - prev[1];
	const length = Math.hypot(dx, dy);
	if (length < 2) return [];

	const angle = Math.atan2(dy, dx);
	const headLength = Math.min(24, Math.max(10, element.strokeWidth * 4.5, length * 0.25));
	const spread = Math.PI / 6;

	const left: CanvasPoint = [
		end[0] - headLength * Math.cos(angle - spread),
		end[1] - headLength * Math.sin(angle - spread),
	];
	const right: CanvasPoint = [
		end[0] - headLength * Math.cos(angle + spread),
		end[1] - headLength * Math.sin(angle + spread),
	];

	const opts = {
		...buildRoughOptions(element, 1),
		fill: undefined,
	};

	return [
		roughGenerator.line(end[0], end[1], left[0], left[1], { ...opts, seed: element.seed + 11 }),
		roughGenerator.line(end[0], end[1], right[0], right[1], { ...opts, seed: element.seed + 23 }),
	];
};

const resolveDrawables = (element: CanvasElement): Drawable[] => {
	const key = buildCacheKey(element);
	const cached = drawableCache.get(key);
	if (cached) return cached;

	const opts = buildRoughOptions(element);
	const width = Math.max(1, Math.abs(element.width));
	const height = Math.max(1, Math.abs(element.height));
	const drawables: Drawable[] = [];

	if (element.type === "rectangle") {
		drawables.push(roughGenerator.rectangle(0, 0, width, height, opts));
	} else if (element.type === "ellipse") {
		drawables.push(roughGenerator.ellipse(width / 2, height / 2, width, height, opts));
	} else if (element.type === "diamond") {
		drawables.push(
			roughGenerator.polygon(
				[
					[width / 2, 0],
					[width, height / 2],
					[width / 2, height],
					[0, height / 2],
				],
				opts,
			),
		);
	} else if (element.type === "line" || element.type === "arrow") {
		const pts = element.points?.length
			? element.points
			: ([
					[0, 0],
					[width, height],
				] as CanvasPoint[]);
		const lineOpts = { ...opts, fill: undefined };
		if (element.type === "arrow" && pts.length === 3) {
			drawables.push(
				roughGenerator.curve(
					sampleQuadraticCurve(pts[0], pts[1], pts[2]),
					lineOpts,
				),
			);
		} else if (pts.length === 2) {
			drawables.push(roughGenerator.line(pts[0][0], pts[0][1], pts[1][0], pts[1][1], lineOpts));
		} else {
			drawables.push(
				roughGenerator.linearPath(
					pts.map(([px, py]) => [px, py]),
					lineOpts,
				),
			);
		}
		if (element.type === "arrow") {
			drawables.push(...buildArrowHeadDrawables(element, pts));
		}
	}

	setCache(key, drawables);
	return drawables;
};

const drawOps = (ctx: Konva.Context, ops: Drawable["sets"][number]["ops"]): void => {
	ctx.beginPath();
	for (const op of ops) {
		const d = op.data;
		if (op.op === "move") {
			ctx.moveTo(d[0], d[1]);
		} else if (op.op === "lineTo") {
			ctx.lineTo(d[0], d[1]);
		} else if (op.op === "bcurveTo") {
			ctx.bezierCurveTo(d[0], d[1], d[2], d[3], d[4], d[5]);
		}
	}
};

const applyStrokeDash = (ctx: CanvasRenderingContext2D, element: CanvasElement): void => {
	if (element.strokeStyle === "dashed") {
		ctx.setLineDash([Math.max(6, element.strokeWidth * 4), Math.max(4, element.strokeWidth * 2.5)]);
	} else if (element.strokeStyle === "dotted") {
		ctx.setLineDash([Math.max(1.5, element.strokeWidth * 0.9), Math.max(3.5, element.strokeWidth * 2.2)]);
	} else {
		ctx.setLineDash([]);
	}
};

const renderStraightLine = (ctx: Konva.Context, element: CanvasElement): void => {
	const points = element.points?.length
		? element.points
		: ([[0, 0], [element.width, element.height]] as CanvasPoint[]);
	if (points.length < 2) return;

	const nativeCtx = ctx._context;
	nativeCtx.save();
	nativeCtx.beginPath();
	nativeCtx.lineCap = "round";
	nativeCtx.lineJoin = "round";
	applyStrokeDash(nativeCtx, element);
	nativeCtx.strokeStyle = element.stroke;
	nativeCtx.lineWidth = element.strokeWidth;
	nativeCtx.moveTo(points[0][0], points[0][1]);
	for (let index = 1; index < points.length; index += 1) {
		nativeCtx.lineTo(points[index][0], points[index][1]);
	}
	nativeCtx.stroke();
	nativeCtx.restore();
};

const renderFreehand = (ctx: Konva.Context, element: CanvasElement): void => {
	const rawPoints = element.points ?? [];
	if (rawPoints.length === 0) return;

	const nativeCtx = ctx._context;
	const strokeInput = rawPoints.map(([px, py], index) =>
		element.pressures?.[index] !== undefined ? [px, py, element.pressures[index]] : [px, py],
	);
	const outline = getStroke(strokeInput, {
		size: Math.max(2, element.strokeWidth * 2.3),
		thinning: 0.45,
		smoothing: 0.55,
		streamline: 0.5,
		simulatePressure: !element.pressures?.length,
	});

	if (outline.length === 0) return;

	nativeCtx.save();
	ctx.beginPath();
	const [firstX, firstY] = outline[0];
	ctx.moveTo(firstX, firstY);
	for (let index = 0; index < outline.length; index += 1) {
		const [x0, y0] = outline[index];
		const [x1, y1] = outline[(index + 1) % outline.length];
		ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
	}
	ctx.closePath();
	nativeCtx.fillStyle = element.stroke;
	ctx.fill();
	nativeCtx.restore();
};

export const renderCanvasElementScene = (ctx: Konva.Context, element: CanvasElement): void => {
	if (element.type === "line") {
		renderStraightLine(ctx, element);
		return;
	}
	if (element.type === "freedraw") {
		renderFreehand(ctx, element);
		return;
	}

	const nativeCtx = ctx._context;
	const drawables = resolveDrawables(element);

	nativeCtx.save();
	nativeCtx.lineCap = "round";
	nativeCtx.lineJoin = "round";

	for (const drawable of drawables) {
		for (const opSet of drawable.sets) {
			drawOps(ctx, opSet.ops);
			if (opSet.type === "fillPath") {
				nativeCtx.setLineDash([]);
				nativeCtx.fillStyle = element.fill;
				ctx.fill();
			} else if (opSet.type === "fillSketch") {
				nativeCtx.setLineDash([]);
				nativeCtx.strokeStyle = element.fill;
				nativeCtx.lineWidth = Math.max(1, element.strokeWidth * 0.65);
				ctx.stroke();
			} else if (opSet.type === "path") {
				applyStrokeDash(nativeCtx, element);
				nativeCtx.strokeStyle = element.stroke;
				nativeCtx.lineWidth = element.strokeWidth;
				ctx.stroke();
			}
		}
	}

	nativeCtx.restore();
};

export const renderCanvasElementHit = (ctx: Konva.Context, shape: Konva.Shape, element: CanvasElement): void => {
	const width = Math.max(1, Math.abs(element.width));
	const height = Math.max(1, Math.abs(element.height));

	ctx.beginPath();
	if (element.type === "freedraw" || element.type === "line" || element.type === "arrow") {
		const pts = element.points ?? [];
		if (element.type === "arrow" && pts.length === 3) {
			ctx.moveTo(pts[0][0], pts[0][1]);
			ctx.quadraticCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1]);
		} else if (pts.length >= 2) {
			ctx.moveTo(pts[0][0], pts[0][1]);
			for (let index = 1; index < pts.length; index += 1) {
				ctx.lineTo(pts[index][0], pts[index][1]);
			}
		} else {
			ctx.rect(0, 0, Math.max(12, width), Math.max(12, height));
		}
		ctx.strokeShape(shape);
		return;
	}

	if (element.type === "ellipse") {
		ctx.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
	} else if (element.type === "diamond") {
		ctx.moveTo(width / 2, 0);
		ctx.lineTo(width, height / 2);
		ctx.lineTo(width / 2, height);
		ctx.lineTo(0, height / 2);
		ctx.closePath();
	} else {
		ctx.rect(0, 0, width, height);
	}

	if (element.fill !== "transparent") {
		ctx.fillStrokeShape(shape);
	} else {
		ctx.strokeShape(shape);
	}
};

export { computeCanvasPointsBounds };
