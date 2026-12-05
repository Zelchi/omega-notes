import { paragraphIndexAt, paragraphStarts } from "@/entities/note/model/text-alignment";
import type { TextFlowFragment } from "../../lib/text-flow-layout";

export const targetEmptyLineOffset = (
	text: string,
	offset: number,
	previous: boolean,
	fragments: Pick<TextFlowFragment, "start" | "end" | "beforeTable" | "format">[],
): number | undefined => {
	const starts = paragraphStarts(text);
	const paragraph = paragraphIndexAt(starts, offset);
	const end = starts[paragraph + 1] === undefined ? text.length : starts[paragraph + 1]! - 1;
	if (text.slice(starts[paragraph], end).length) return undefined;
	const target = previous ? paragraph - 1 : paragraph + 1;
	if (target < 0 || target >= starts.length) return undefined;
	const nextOffset = previous ? starts[paragraph]! - 1 : starts[target]!;
	const table = fragments.find((fragment) =>
		fragment.format?.block.kind === "table" && nextOffset >= fragment.start && nextOffset < fragment.end
	);
	if (table && !fragments.some((fragment) => fragment.beforeTable && fragment.start === nextOffset)) return undefined;
	return nextOffset;
};
