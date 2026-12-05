import { createSignal, onCleanup, onMount, type Accessor } from "solid-js";
import { readNoteClipboard } from "./clipboard";

export type NoteContextMenuState = { x: number; y: number; selectedText?: string };

export const CONTEXT_MENU_MARGIN = 8;

export const clampContextMenu = (
	clientX: number,
	clientY: number,
	width: number,
	height: number,
	margin: number = CONTEXT_MENU_MARGIN,
) => ({
	x: Math.max(margin, Math.min(clientX, window.innerWidth - width - margin)),
	y: Math.max(margin, Math.min(clientY, window.innerHeight - height - margin)),
});

export const useNoteContextMenu = (options: {
	editable: Accessor<boolean>;
	locked?: Accessor<boolean | undefined>;
	pasteText: (text: string, plainText: boolean) => void;
	onPasteImages?: (files: File[]) => void;
	onOpenFind: (query?: string) => void;
	onOpenExternalUrl: (url: string) => void;
	rememberCurrentSelection: () => void;
	placeCaretAtPoint: (clientX: number, clientY: number) => boolean;
}) => {
	const [contextMenu, setContextMenu] = createSignal<NoteContextMenuState>();
	let contextMenuElement: HTMLDivElement | undefined;

	const openContextMenu = (event: MouseEvent): void => {
		const target = event.target;
		if (target instanceof Element && target.closest("input, textarea, select, [data-editable-table], [data-note-find-ui]")) return;
		event.preventDefault();
		event.stopPropagation();
		const selection = window.getSelection();
		const selectedRange = selection && !selection.isCollapsed && selection.rangeCount ? selection.getRangeAt(0) : undefined;
		const clickedSelection = selectedRange && [...selectedRange.getClientRects()].some((rect) =>
			event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom);
		const selectedText = clickedSelection ? selection?.toString() : undefined;
		const hasSelection = Boolean(selectedText?.trim());
		if (clickedSelection) options.rememberCurrentSelection();
		else if (options.editable() && !options.locked?.()) options.placeCaretAtPoint(event.clientX, event.clientY);
		const width = 220;
		const height = hasSelection ? 180 : 112;
		setContextMenu({
			...clampContextMenu(event.clientX, event.clientY, width, height),
			selectedText: hasSelection ? selectedText : undefined,
		});
	};

	const pasteFromClipboard = async (plainText: boolean): Promise<void> => {
		try {
			const clipboard = navigator.clipboard;
			if (!clipboard) throw new Error("Clipboard API is unavailable");
			const paste = await readNoteClipboard(clipboard, plainText, Boolean(options.onPasteImages));
			if (paste.images.length && options.onPasteImages) {
				options.onPasteImages(paste.images);
				setContextMenu(undefined);
				return;
			}
			if (paste.text !== undefined) options.pasteText(paste.text, plainText);
			setContextMenu(undefined);
		} catch (error) {
			console.error(error);
		}
	};

	onMount(() => {
		const closeOutside = (event: PointerEvent): void => {
			if (event.target instanceof Node && contextMenuElement?.contains(event.target)) return;
			setContextMenu(undefined);
		};
		const closeOnEscape = (event: KeyboardEvent): void => {
			if (event.key !== "Escape" || !contextMenu()) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			setContextMenu(undefined);
		};
		window.addEventListener("pointerdown", closeOutside, true);
		window.addEventListener("keydown", closeOnEscape, true);
		onCleanup(() => {
			window.removeEventListener("pointerdown", closeOutside, true);
			window.removeEventListener("keydown", closeOnEscape, true);
		});
	});

	return {
		contextMenu,
		openContextMenu,
		pasteFromClipboard,
		close: () => setContextMenu(undefined),
		setContextMenuElement: (element: HTMLDivElement) => { contextMenuElement = element; },
	};
};
