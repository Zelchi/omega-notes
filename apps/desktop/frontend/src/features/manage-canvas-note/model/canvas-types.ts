import type { CanvasElement, CanvasFillStyle, CanvasStrokeStyle } from "@/entities/note";

export type CanvasTool =
	| "select"
	| "freedraw"
	| "rectangle"
	| "ellipse"
	| "diamond"
	| "line"
	| "arrow"
	| "text"
	| "eraser"
	| "lock"
	| "unlock";

export type CanvasTextFormat = "bold" | "italic" | "underline" | "strike";

export type CanvasToolStyle = {
	stroke: string;
	fill: string;
	strokeWidth: number;
	strokeStyle: CanvasStrokeStyle;
	fillStyle: CanvasFillStyle;
	roughness: number;
	opacity: number;
	fontSize: number;
	bold: boolean;
	italic: boolean;
	underline: boolean;
	strike: boolean;
};

export type CanvasCamera = {
	x: number;
	y: number;
	zoom: number;
};

export type CanvasTextEditRequest = {
	elementId: string | null;
	worldX: number;
	worldY: number;
	screenX: number;
	screenY: number;
	initialText: string;
	fontSize: number;
	color: string;
	textAlign?: "left" | "center" | "right";
	bold: boolean;
	italic: boolean;
	underline: boolean;
	strike: boolean;
	zoom: number;
	textBox?: boolean;
	containerId?: string;
	width?: number;
	height?: number;
	rotation?: number;
};

export type CanvasEngineCallbacks = {
	onStateChange?: (state: import("@/entities/note").CanvasNoteDocument) => void;
	onSelectionChange?: (ids: string[]) => void;
	onMarqueeChange?: (active: boolean) => void;
	onPanStart?: () => void;
	onLockPreviewChange?: (ids: string[]) => void;
	onToolChange?: (tool: CanvasTool) => void;
	onCameraChange?: (camera: CanvasCamera) => void;
	onHistoryChange?: (status: { canUndo: boolean; canRedo: boolean }) => void;
	onTextEditRequest?: (request: CanvasTextEditRequest) => void;
};

export const CANVAS_DEFAULT_FONT_SIZE = 16;

export const DEFAULT_CANVAS_TOOL_STYLE: CanvasToolStyle = {
	stroke: "#f0f0f1",
	fill: "transparent",
	strokeWidth: 2,
	strokeStyle: "solid",
	fillStyle: "hachure",
	roughness: 1.4,
	opacity: 100,
	fontSize: CANVAS_DEFAULT_FONT_SIZE,
	bold: false,
	italic: false,
	underline: false,
	strike: false,
};

export const CANVAS_STROKE_PALETTE = [
	"#f0f0f1",
	"#a0a0a5",
	"#e05d5d",
	"#e29a42",
	"#5bb974",
	"#5c9ce6",
	"#a478e8",
	"#171719",
] as const;

export const CANVAS_FILL_PALETTE = [
	"transparent",
	"#3a3a40",
	"#3b1d1d",
	"#3a2b17",
	"#1a3322",
	"#1b2b3d",
	"#2b213a",
	"#f0f0f1",
] as const;

export const CANVAS_BACKGROUND_PALETTE = [
	"#18181a",
	"#111112",
	"#1c1c1e",
	"#1a1415",
	"#141b17",
	"#181a1f",
	"#f8f8f9",
	"#ffffff",
] as const;

export type CanvasElementPatch = Partial<
	Pick<
		CanvasElement,
		"stroke" | "fill" | "strokeWidth" | "strokeStyle" | "fillStyle" | "roughness" | "opacity" | "fontSize" | "bold" | "italic" | "underline" | "strike"
	>
>;
