import { invoke, isDesktopRuntime, listen } from '@/shared/lib/desktop';
export type Update = { version: string; body?: string };
type DownloadEvent =
    | { event: 'Started'; data: { contentLength?: number } }
    | { event: 'Progress'; data: { chunkLength: number } }
    | { event: 'Finished' };
export const updatesConfigured = (): Promise<boolean> =>
    isDesktopRuntime() ? invoke('updater_ready') : Promise.resolve(false);
export const checkForUpdates = async (): Promise<Update | null> => invoke('updater_check');
export const downloadUpdate = async (update: Update, onEvent: (event: DownloadEvent) => void): Promise<void> => {
    const unlisten = await listen<DownloadEvent>('update-download', event => onEvent(event.payload));
    try { await invoke('updater_download', { version: update.version }); } finally { unlisten(); }
};
export const installUpdate = async (update: Update): Promise<void> =>
    invoke('updater_install', { version: update.version });
