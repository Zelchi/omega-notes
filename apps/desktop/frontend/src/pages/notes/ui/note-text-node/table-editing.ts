import type { TableBlock } from "@/features/edit-table";
import { paragraphStarts } from "@/entities/note/model/text-alignment";

export type TableBlockRange = { start: number; end: number };

export const tableBlockRange = (text: string, block: TableBlock): TableBlockRange | undefined => {
	const start = paragraphStarts(text)[block.sourceLine];
	if (start === undefined || text.slice(start, start + block.text.length) !== block.text) return undefined;
	return { start, end: start + block.text.length };
};

export const tableDeleteRange = (text: string, block: TableBlock): TableBlockRange | undefined => {
	const range = tableBlockRange(text, block);
	if (!range) return undefined;
	return { ...range, end: range.end + Number(text[range.end] === "\n") };
};

export type TableExitTarget = { offset: number; prependNewline: boolean; appendNewline: boolean };

export const tableExitTarget = (text: string, block: TableBlock, after: boolean): TableExitTarget => {
	const start = paragraphStarts(text)[block.sourceLine] ?? 0;
	if (!after) return { offset: Math.max(0, start - 1), prependNewline: start === 0, appendNewline: false };
	const end = start + block.text.length;
	if (text[end] === "\n") return { offset: end + 1, prependNewline: false, appendNewline: false };
	return { offset: end + 1, prependNewline: false, appendNewline: true };
};
