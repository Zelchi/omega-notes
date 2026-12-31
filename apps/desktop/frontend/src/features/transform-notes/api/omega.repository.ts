import { invoke } from "@/shared/lib/desktop";

export type OmegaExportResult = { exported: boolean };
export type OmegaImportResult = { noteId: string };

export const exportNoteOmega = (vaultId: string, noteId: string, path: string): Promise<OmegaExportResult> =>
	invoke<OmegaExportResult>("export_note_omega", { vaultId, noteId, path });

export const importOmegaNote = (vaultId: string, path: string): Promise<OmegaImportResult> =>
	invoke<OmegaImportResult>("import_omega_note", { vaultId, path });
