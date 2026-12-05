export type SelectionBounds = { id: string; left: number; top: number; right: number; bottom: number };
export type ScreenRect = { left: number; top: number; right: number; bottom: number };

export const selectionScreenRect = (startX: number, startY: number, currentX: number, currentY: number): ScreenRect => ({
	left: Math.min(startX, currentX),
	top: Math.min(startY, currentY),
	right: Math.max(startX, currentX),
	bottom: Math.max(startY, currentY),
});

export const selectionBoxRect = (rect: ScreenRect, boardLeft: number, boardTop: number) => ({
	x: rect.left - boardLeft,
	y: rect.top - boardTop,
	width: rect.right - rect.left,
	height: rect.bottom - rect.top,
});

export const selectionWorldRect = (
	rect: ScreenRect,
	boardLeft: number,
	boardTop: number,
	originX: number,
	originY: number,
	scale: number,
): ScreenRect => ({
	left: (rect.left - boardLeft - originX) / scale,
	top: (rect.top - boardTop - originY) / scale,
	right: (rect.right - boardLeft - originX) / scale,
	bottom: (rect.bottom - boardTop - originY) / scale,
});

export const selectionHitIds = (
	bounds: SelectionBounds[],
	world: ScreenRect,
	additive: boolean,
	baseline: ReadonlySet<string>,
): Set<string> => {
	const next = additive ? new Set(baseline) : new Set<string>();
	for (const box of bounds) {
		if (box.left <= world.right && box.right >= world.left && box.top <= world.bottom && box.bottom >= world.top) next.add(box.id);
	}
	return next;
};
