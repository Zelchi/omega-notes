import { createUuidV7 } from "@/shared/lib/ids";
import type { NoteMediaSource } from "./note";
import {
	canvasElementMediaSource,
	type CanvasNoteDocument,
} from "./canvas-document";

export type NoteTextAlignment = "left" | "center" | "justify" | "right";

export type NoteTextElement = {
	id: string;
	type: "text";
	x: number;
	y: number;
	width: number;
	height: number;
	text: string;
	alignment: NoteTextAlignment;
	paragraphAlignments?: NoteTextAlignment[];
};

export type NoteImageElement = {
	id: string;
	type: "image";
	x: number;
	y: number;
	width: number;
	height: number;
	imageId?: string;
	dataUrl?: string;
};

export type NoteAudioElement = {
	id: string;
	type: "audio";
	x: number;
	y: number;
	width: number;
	height: number;
	volume: number;
	audioId?: string;
	extension: string;
	dataUrl?: string;
};

export type NoteVideoElement = {
	id: string;
	type: "video";
	x: number;
	y: number;
	width: number;
	height: number;
	videoId?: string;
	extension: string;
	dataUrl?: string;
};

export type NotePositionedElement = NoteImageElement | NoteAudioElement | NoteVideoElement;
export type NoteMediaElement = NoteAudioElement | NoteVideoElement;
export type NoteElement = NoteTextElement | NotePositionedElement;

export type NoteTextDocument = {
	format: "omega-document";
	version: 1;
	page: { width: number; height: number };
	elements: NoteElement[];
};

export type NoteDocument = NoteTextDocument | CanvasNoteDocument;

export const isCanvasDocument = (document: NoteDocument): document is CanvasNoteDocument =>
	document.format === "omega-canvas";

export const noteMediaSource = (element: NotePositionedElement): NoteMediaSource | undefined => {
	if (element.type === "image") {
		if (element.imageId) return { type: "image", imageId: element.imageId };
		if (element.dataUrl) return { type: "image", dataUrl: element.dataUrl };
		return undefined;
	}
	if (element.type === "audio") {
		if (element.audioId) return { type: "audio", audioId: element.audioId, extension: element.extension };
		if (element.dataUrl) return { type: "audio", dataUrl: element.dataUrl, extension: element.extension };
		return undefined;
	}
	if (element.videoId) return { type: "video", videoId: element.videoId, extension: element.extension };
	if (element.dataUrl) return { type: "video", dataUrl: element.dataUrl, extension: element.extension };
	return undefined;
};

const DEFAULT_PAGE_SIZE = { width: 794, height: 1123 };
export const MIN_AUDIO_WIDTH = 340;
export const DEFAULT_AUDIO_VOLUME = 0.5;

export const createTextElement = (text = "", x = 32, y = 32, width = 728): NoteTextElement => {
	const lines = Math.max(1, text.split("\n").length);
	return {
		id: createUuidV7(),
		type: "text",
		x,
		y,
		width,
		height: Math.max(44, lines * 29 + 16),
		text,
		alignment: "left",
	};
};

export const createImageElement = (
	source: { imageId: string } | { dataUrl: string },
	x = 32,
	y = 32,
): NoteImageElement => {
	return {
		id: createUuidV7(),
		type: "image",
		x,
		y,
		width: 360,
		height: 0,
		...source,
	};
};

export const createAudioElement = (
	source: { audioId: string; extension: string } | { dataUrl: string; extension: string },
	x = 32,
	y = 32,
): NoteAudioElement => ({
	id: createUuidV7(),
	type: "audio",
	x,
	y,
	width: 360,
	height: 54,
	volume: DEFAULT_AUDIO_VOLUME,
	...source,
});

export const createVideoElement = (
	source: { videoId: string; extension: string } | { dataUrl: string; extension: string },
	x = 32,
	y = 32,
): NoteVideoElement => ({
	id: createUuidV7(),
	type: "video",
	x,
	y,
	width: 360,
	height: 203,
	...source,
});

export const createEmptyDocument = (): NoteTextDocument => {
	return {
		format: "omega-document",
		version: 1,
		page: { ...DEFAULT_PAGE_SIZE },
		elements: [createTextElement()],
	};
};

export const documentTextElements = (document: NoteDocument): { id: string; text: string }[] => {
	if (document.format === "omega-document") {
		return document.elements.flatMap((element) => (element.type === "text" ? [{ id: element.id, text: element.text }] : []));
	}
	return document.elements.flatMap((element) => (element.type === "text" ? [{ id: element.id, text: element.text ?? "" }] : []));
};

export const updateDocumentTextElements = (
	document: NoteDocument,
	updates: ReadonlyMap<string, string>,
): NoteDocument => {
	let changed = false;
	if (document.format === "omega-document") {
		const elements = document.elements.map((element) => {
			if (element.type !== "text" || !updates.has(element.id)) return element;
			const text = updates.get(element.id)!;
			if (text === element.text) return element;
			changed = true;
			return { ...element, text };
		});
		return changed ? { ...document, elements } : document;
	}
	const elements = document.elements.map((element) => {
		if (element.type !== "text" || !updates.has(element.id)) return element;
		const text = updates.get(element.id)!;
		if (text === (element.text ?? "")) return element;
		changed = true;
		return { ...element, text };
	});
	return changed ? { ...document, elements } : document;
};

export const documentMediaSources = (document: NoteDocument): { elementId: string; source: NoteMediaSource }[] => {
	if (document.format === "omega-document") {
		return document.elements.flatMap((element) => {
			if (element.type === "text") return [];
			const source = noteMediaSource(element);
			return source ? [{ elementId: element.id, source }] : [];
		});
	}
	return document.elements.flatMap((element) => {
		const source = canvasElementMediaSource(element);
		return source ? [{ elementId: element.id, source }] : [];
	});
};

export const documentText = (document: NoteDocument): string => {
	return documentTextElements(document).map((element) => element.text).join("\n");
};
