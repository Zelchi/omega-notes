export async function installAndRelaunch(
	install: () => Promise<unknown>,
	relaunch: () => unknown,
	quit: () => unknown | Promise<unknown>,
): Promise<void> {
	await install();
	relaunch();
	await quit();
}
