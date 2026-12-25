export const shouldRelaunchAfterInstall = (platform: string = process.platform): boolean => platform !== "win32";

export const installAndRelaunch = async (
	install: () => Promise<void>,
	relaunch: () => unknown,
	quit: () => unknown | Promise<unknown>,
): Promise<void> => {
	await install();
	relaunch();
	await quit();
};
