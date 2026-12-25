import { constants as fsConstants } from 'node:fs';
import { lstat, open, realpath, type FileHandle } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

const isCanonicalUuid = (value: unknown): value is string =>
	typeof value === 'string'
	&& /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);

const imageTypes = new Map<string, string>([
	['png', 'image/png'],
	['jpg', 'image/jpeg'],
	['jpeg', 'image/jpeg'],
	['gif', 'image/gif'],
	['webp', 'image/webp'],
	['bmp', 'image/bmp'],
	['avif', 'image/avif'],
]);

const pdfAssetFolders = new Set(['cmaps', 'iccs', 'standard_fonts', 'wasm']);

const isWithinDirectory = (directory: string, candidate: string): boolean => {
	const pathFromDirectory = relative(directory, candidate);
	return pathFromDirectory !== ''
		&& pathFromDirectory !== '..'
		&& !pathFromDirectory.startsWith(`..${sep}`)
		&& !isAbsolute(pathFromDirectory);
};

const safePdfAssetPath = async (assetRoot: string | undefined, pathname: string): Promise<string | undefined> => {
	if (!assetRoot || typeof pathname !== 'string') return undefined;
	const segments = pathname.split('/').filter(Boolean);
	const folder = segments[1];
	if (
		segments.length < 3
		|| segments[0] !== 'pdfjs'
		|| !folder
		|| !pdfAssetFolders.has(folder)
		|| segments.some(segment => segment === '.' || segment === '..' || !/^[A-Za-z0-9_.-]+$/.test(segment))
	) return undefined;
	const root = resolve(assetRoot);
	const candidates = [resolve(root, ...segments), resolve(root, ...segments.slice(1))];
	let actualRoot: string;
	try {
		actualRoot = await realpath(root);
	} catch {
		return undefined;
	}
	for (const candidate of candidates) {
		if (!isWithinDirectory(root, candidate)) continue;
		try {
			const actual = await realpath(candidate);
			if (isWithinDirectory(actualRoot, actual) && (await lstat(actual)).isFile()) return actual;
		} catch {
			continue;
		}
	}
	return undefined;
};

const response = (status: number, message: string): Response => new Response(message, {
	status,
	headers: {
		'Cache-Control': 'no-store',
		'X-Content-Type-Options': 'nosniff',
		'Content-Type': 'text/plain; charset=utf-8',
	},
});

const openRegularFileStream = async (filePath: string): Promise<Readable | undefined> => {
	const flags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0);
	let handle: FileHandle | undefined;
	try {
		handle = await open(filePath, flags);
		const info = await handle.stat();
		if (!info.isFile()) {
			await handle.close().catch(() => {});
			return undefined;
		}
		const stream = handle.createReadStream({ autoClose: true });
		stream.once('error', () => { void handle?.close().catch(() => {}); });
		return stream;
	} catch {
		await handle?.close().catch(() => {});
		return undefined;
	}
};

export type ResolveImagePath = (vaultId: string, imageId: string) => Promise<string>;

export async function serveNoteImage(
	request: Request,
	resolveImagePath: ResolveImagePath,
	pdfAssetRoot?: string,
): Promise<Response> {
	if (request.method !== 'GET') return response(405, 'Method not allowed');
	try {
		const url = new URL(request.url);
		if (
			url.protocol === 'omega-image:'
			&& url.hostname === 'static'
			&& !url.username
			&& !url.password
			&& !url.port
			&& !url.search
			&& !url.hash
		) {
			const path = await safePdfAssetPath(pdfAssetRoot, url.pathname);
			if (!path) return response(404, 'Asset unavailable');
			const stream = await openRegularFileStream(path);
			if (!stream) return response(404, 'Asset unavailable');
			const contentType = extname(path).toLowerCase() === '.wasm' ? 'application/wasm' : 'application/octet-stream';
			return new Response(Readable.toWeb(stream) as unknown as BodyInit, {
				status: 200,
				headers: {
					'Content-Type': contentType,
					'Access-Control-Allow-Origin': '*',
					'Cache-Control': 'no-store',
					'X-Content-Type-Options': 'nosniff',
				},
			});
		}
		const vaultId = url.hostname;
		const imageId = url.pathname.slice(1);
		if (
			url.protocol !== 'omega-image:'
			|| url.username
			|| url.password
			|| url.port
			|| url.search
			|| url.hash
			|| !isCanonicalUuid(vaultId)
			|| !isCanonicalUuid(imageId)
			|| url.pathname !== `/${imageId}`
		) {
			return response(404, 'Image unavailable');
		}
		const imagePath = await resolveImagePath(vaultId, imageId);
		const extension = extname(imagePath).slice(1).toLowerCase();
		const contentType = imageTypes.get(extension);
		if (!contentType) return response(404, 'Image unavailable');
		const stream = await openRegularFileStream(imagePath);
		if (!stream) return response(404, 'Image unavailable');
		return new Response(Readable.toWeb(stream) as unknown as BodyInit, {
			status: 200,
			headers: {
				'Content-Type': contentType,
				'Cache-Control': 'no-store',
				'X-Content-Type-Options': 'nosniff',
			},
		});
	} catch (error) {
		if (String(error).includes('NOTE_IMAGE_VAULT_CHANGED')) return response(403, 'Vault changed');
		return response(404, 'Image unavailable');
	}
}
