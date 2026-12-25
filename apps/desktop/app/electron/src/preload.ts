import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';

contextBridge.exposeInMainWorld('omegaDesktop', {
	invoke: (command: string, args?: Record<string, unknown>) => ipcRenderer.invoke('omega:invoke', command, args),
	onEvent: (callback: (name: string, payload: unknown) => void) => {
		const listener = (_event: IpcRendererEvent, name: string, payload: unknown) => callback(name, payload);
		ipcRenderer.on('omega:event', listener);
		return () => ipcRenderer.removeListener('omega:event', listener);
	},
	onChannel: (callback: (id: string, payload: unknown) => void) => {
		const listener = (_event: IpcRendererEvent, id: string, payload: unknown) => callback(id, payload);
		ipcRenderer.on('omega:channel', listener);
		return () => ipcRenderer.removeListener('omega:channel', listener);
	},
	pathForFile: (file: File) => webUtils.getPathForFile(file),
});
