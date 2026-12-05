import { parseNoteTextLinks } from "@/entities/note/model/text-links";

export const collectReferenceTitles = (
	texts: string[],
	previous: Record<string, string>,
	resolveTitle: (target: string) => string | undefined,
): Record<string, string> => {
	const result: Record<string, string> = {};
	for (const text of texts) for (const link of parseNoteTextLinks(text)) {
		if (link.kind !== "note") continue;
		const title = resolveTitle(link.target) ?? previous[link.target];
		if (typeof title === "string") result[link.target] = title;
	}
	return result;
};
