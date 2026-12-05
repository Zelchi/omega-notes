export type NoteOptionsBounds = { left: number; top: number; bottom: number; width: number };
export type NoteOptionsViewport = { width: number; height: number };
export type NoteOptionsLayout = { left: number; top: number; width: number; maxHeight: number };

export const noteOptionsLayout = (
	bounds: NoteOptionsBounds,
	viewport: NoteOptionsViewport,
	optionCount: number,
	hasCreateOption: boolean,
	margin = 8,
): NoteOptionsLayout => {
	const below = viewport.height - bounds.bottom - margin;
	const above = bounds.top - margin;
	const requestedHeight = Math.min(240, Math.max(36, optionCount * 34 + (hasCreateOption ? 35 : 0) + 2));
	const opensBelow = below >= requestedHeight || below >= above;
	const maxHeight = Math.max(0, Math.min(requestedHeight, opensBelow ? below : above));
	const top = opensBelow ? bounds.bottom + 4 : bounds.top - 4 - maxHeight;
	const left = Math.max(margin, Math.min(bounds.left, viewport.width - bounds.width - margin));
	return { left, top, width: bounds.width, maxHeight };
};
