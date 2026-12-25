// Typecheck/electron-bundle fallback. Real Electrobun builds alias `electrobun/view`
// to the Hutch-projected devkit SDK (see frontend/vite.config.ts).
export class Electroview {
	static defineRPC() {
		return { request: new Proxy({}, { get: () => async () => { throw new Error('electrobun view SDK unavailable'); } }), send: new Proxy({}, { get: () => () => {} }) };
	}
	rpc = Electroview.defineRPC();
	constructor(_config: { rpc: unknown }) {}
}
