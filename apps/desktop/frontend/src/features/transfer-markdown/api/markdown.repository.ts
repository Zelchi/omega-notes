import { invoke } from "@/shared/lib/desktop";

export type MarkdownExportResult = { exported: number; failed: number };
export type MarkdownImportResult = { imported: number; failed: number };

export const exportVaultMarkdown = (vaultId: string, directory: string): Promise<MarkdownExportResult> =>
	invoke<MarkdownExportResult>("export_vault_markdown", { vaultId, directory });

export const importVaultMarkdown = (vaultId: string, paths: string[]): Promise<MarkdownImportResult> =>
	invoke<MarkdownImportResult>("import_vault_markdown", { vaultId, paths });
