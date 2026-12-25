declare module "electrobun/view" {
	export class Electroview<Schema = unknown> {
		static defineRPC<T = unknown>(config: unknown): { request: Record<string, (...args: any[]) => Promise<any>>; send: Record<string, (...args: any[]) => unknown> };
		rpc?: { request: Record<string, (...args: any[]) => Promise<any>>; send: Record<string, (...args: any[]) => unknown> };
		constructor(config: { rpc: unknown });
	}
}
