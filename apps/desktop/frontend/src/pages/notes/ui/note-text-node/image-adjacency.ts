import type { NotePositionedElement } from "@/entities/note";

export const IMAGE_TEXT_MARGIN = 15;

export const hitsImageMargin = (
	elements: NotePositionedElement[],
	pageX: number,
	pageY: number,
	margin: number = IMAGE_TEXT_MARGIN,
): boolean => elements.some((element) =>
	pageX >= element.x - margin &&
	pageX <= element.x + element.width + margin &&
	pageY >= element.y - margin &&
	pageY <= element.y + element.height + margin
);
