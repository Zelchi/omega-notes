export const suggestMarkdownFileName = (title: string): string => {
	const sanitized = title.trim()
		.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, "_")
		.slice(0, 60)
		.trim()
		.replace(/[. ]+$/g, "");
	const base = sanitized && sanitized !== "." && sanitized !== ".." ? sanitized : "nota";
	return `${base}.md`;
};
