import { invoke } from "@/shared/lib/desktop";

export type MarkdownExportResult = { exported: boolean };
export type MarkdownImportResult = { noteId: string };

export const exportNoteMarkdown = (vaultId: string, noteId: string, path: string): Promise<MarkdownExportResult> =>
	invoke<MarkdownExportResult>("export_note_markdown", { vaultId, noteId, path });

export const importMarkdownNote = (vaultId: string, path: string): Promise<MarkdownImportResult> =>
	invoke<MarkdownImportResult>("import_markdown_note", { vaultId, path });
