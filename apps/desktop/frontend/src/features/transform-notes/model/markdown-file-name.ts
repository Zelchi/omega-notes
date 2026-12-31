export type NoteFileExtension = "md" | "omega";

export const isOmegaNotePath = (path: string): boolean => /\.omega$/i.test(path);
export const isMarkdownNotePath = (path: string): boolean => /\.(md|markdown)$/i.test(path);

export const suggestNoteFileName = (title: string, extension: NoteFileExtension): string => {
	const sanitized = title.trim()
		.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, "_")
		.slice(0, 60)
		.trim()
		.replace(/[. ]+$/g, "");
	const base = sanitized && sanitized !== "." && sanitized !== ".." ? sanitized : "nota";
	return `${base}.${extension}`;
};

export const suggestMarkdownFileName = (title: string): string => suggestNoteFileName(title, "md");
export const suggestOmegaFileName = (title: string): string => suggestNoteFileName(title, "omega");
