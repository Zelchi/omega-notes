import type { NoteTextAlignment } from "@/entities/note";
import type { TextSelection } from "@/features/format-text";
import { noteLinkAtCaret } from "@/features/suggest-note-link/model/link-context";

export const LINK_BRACKET_INTERVAL = 250;

export type LinkBracketState = {
	time: number;
	offset: number;
	selectedText?: string;
	expectedText?: string;
	paragraphAlignments?: NoteTextAlignment[];
};

export type PendingBracketDeletion = {
	key: string;
	offset: number;
	start: number;
	close: number;
	text: string;
};

export type BracketDeletion = {
	replacement: string;
	range: TextSelection;
	caret: number;
};

export const detectBracketDeletion = (
	text: string,
	range: TextSelection,
	key: string,
): PendingBracketDeletion | undefined => {
	const backward = key === "Backspace";
	const context = noteLinkAtCaret(text, backward ? range.start : range.start + 2);
	if (context?.start !== (backward ? range.start - 2 : range.start)) return undefined;
	const removed = backward ? range.start - 1 : range.start;
	return {
		key,
		offset: removed,
		start: context.start,
		close: context.end - 3,
		text: text.slice(0, removed) + text.slice(removed + 1),
	};
};

export const consumeBracketDeletion = (
	text: string,
	range: TextSelection,
	key: string,
	previous: PendingBracketDeletion | undefined,
): BracketDeletion | undefined => {
	if (range.start !== range.end || previous?.key !== key || previous.offset !== range.start || previous.text !== text) {
		return undefined;
	}
	return {
		replacement: text.slice(previous.start + 1, previous.close),
		range: { start: previous.start, end: previous.close + 2 },
		caret: 0,
	};
};

export const unwrapLinkBrackets = (text: string, range: TextSelection): BracketDeletion | undefined => {
	if (range.end - range.start !== 2 || text.slice(range.start, range.end) !== "[[") return undefined;
	const context = noteLinkAtCaret(text, range.end);
	if (context?.start !== range.start) return undefined;
	return {
		replacement: text.slice(range.end, context.end - 2),
		range: { start: range.start, end: context.end },
		caret: 0,
	};
};

export type BracketKeyDecision =
	| { kind: "wrap"; body: string; closing: string; caret: number; paragraphAlignments?: NoteTextAlignment[] }
	| { kind: "record"; state: LinkBracketState };

export const decideBracketKey = (
	text: string,
	range: TextSelection,
	previous: LinkBracketState | undefined,
	now: number,
	paragraphAlignments?: NoteTextAlignment[],
): BracketKeyDecision => {
	const elapsed = previous ? now - previous.time : Infinity;
	const wrappingSelection = previous?.selectedText !== undefined && previous.expectedText === text;
	if (
		range.start === range.end &&
		previous?.offset === range.start &&
		(wrappingSelection || (elapsed >= 0 && elapsed <= LINK_BRACKET_INTERVAL)) &&
		text[range.start - 1] === "["
	) {
		const body = wrappingSelection ? previous.selectedText! : "";
		const closing = !wrappingSelection && text.slice(range.start, range.start + 2) === "]]" ? "" : "]]";
		return {
			kind: "wrap",
			body,
			closing,
			caret: 1 + body.length,
			paragraphAlignments: wrappingSelection ? previous.paragraphAlignments : undefined,
		};
	}
	return {
		kind: "record",
		state: {
			time: now,
			offset: range.start + 1,
			...(range.end > range.start
				? {
					selectedText: text.slice(range.start, range.end),
					expectedText: text.slice(0, range.start) + "[" + text.slice(range.end),
					paragraphAlignments,
				}
				: {}),
		},
	};
};
