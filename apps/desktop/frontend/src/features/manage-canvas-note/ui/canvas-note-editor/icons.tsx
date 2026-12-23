import type { CanvasTool } from "../../model/canvas-types";

type IconProps = { size?: number };

export const ToolIcon = (props: { tool: CanvasTool }) => {
	const size = 17;
	switch (props.tool) {
		case "select":
			return (
				<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
					<path d="M5 4l13 7-6 2-2 6-5-15z" />
				</svg>
			);
		case "freedraw":
			return (
				<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
					<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
				</svg>
			);
		case "rectangle":
			return (
				<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
					<rect x="4" y="5" width="16" height="14" />
				</svg>
			);
		case "ellipse":
			return (
				<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
					<ellipse cx="12" cy="12" rx="8" ry="7" />
				</svg>
			);
		case "diamond":
			return (
				<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
					<polygon points="12,3 21,12 12,21 3,12" />
				</svg>
			);
		case "line":
			return (
				<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
					<line x1="5" y1="19" x2="19" y2="5" />
				</svg>
			);
		case "arrow":
			return (
				<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
					<line x1="5" y1="19" x2="19" y2="5" />
					<polyline points="11 5 19 5 19 13" />
				</svg>
			);
		case "text":
			return (
				<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
					<polyline points="5 6 5 4 19 4 19 6" />
					<line x1="12" y1="4" x2="12" y2="20" />
					<line x1="9" y1="20" x2="15" y2="20" />
				</svg>
			);
		case "eraser":
			return (
				<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
					<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
					<path d="M22 21H7" />
					<path d="m5 11 9 9" />
				</svg>
			);
		case "lock":
			return (
				<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
					<rect x="5" y="11" width="14" height="9" rx="2" />
					<path d="M8 11V8a4 4 0 0 1 8 0v3" />
				</svg>
			);
		case "unlock":
			return (
				<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
					<rect x="5" y="11" width="14" height="9" rx="2" />
					<path d="M8 11V8a4 4 0 0 1 7.4-2" />
				</svg>
			);
	}
};

export const UndoIcon = (props: IconProps) => (
	<svg aria-hidden="true" width={props.size ?? 17} height={props.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
		<path d="M9 14L4 9l5-5" />
		<path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
	</svg>
);

export const RedoIcon = (props: IconProps) => (
	<svg aria-hidden="true" width={props.size ?? 17} height={props.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
		<path d="M15 14l5-5-5-5" />
		<path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
	</svg>
);

export const GridIcon = (props: IconProps) => (
	<svg aria-hidden="true" width={props.size ?? 17} height={props.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
		<circle cx="6" cy="6" r="1.2" fill="currentColor" />
		<circle cx="12" cy="6" r="1.2" fill="currentColor" />
		<circle cx="18" cy="6" r="1.2" fill="currentColor" />
		<circle cx="6" cy="12" r="1.2" fill="currentColor" />
		<circle cx="12" cy="12" r="1.2" fill="currentColor" />
		<circle cx="18" cy="12" r="1.2" fill="currentColor" />
		<circle cx="6" cy="18" r="1.2" fill="currentColor" />
		<circle cx="12" cy="18" r="1.2" fill="currentColor" />
		<circle cx="18" cy="18" r="1.2" fill="currentColor" />
	</svg>
);

export const StrokeWidthIcon = (props: { weight: number }) => {
	const height = props.weight <= 2 ? 1.5 : props.weight <= 4 ? 3.5 : 6.5;
	const y = 12 - height / 2;
	return (
		<svg aria-hidden="true" width={17} height={17} viewBox="0 0 24 24" fill="currentColor">
			<rect x="3" y={y} width="18" height={height} />
		</svg>
	);
};

export const RoughStyleIcon = (props: { rough: boolean }) => (
	<svg aria-hidden="true" width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
		{props.rough ? <path d="M3 14c2.2-4 4.2-4 6 0s3.8 4 6 0 3.8-4 6 0" /> : <line x1="3" y1="12" x2="21" y2="12" />}
	</svg>
);

export const BoldIcon = (props: IconProps) => (
	<svg aria-hidden="true" width={props.size ?? 17} height={props.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round">
		<path d="M7 5h6a4 4 0 0 1 0 8H7V5Zm0 8h7a3.5 3.5 0 0 1 0 7H7v-7Z" />
	</svg>
);

export const ItalicIcon = (props: IconProps) => (
	<svg aria-hidden="true" width={props.size ?? 17} height={props.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
		<path d="M10 5h8M6 19h8M14 5l-4 14" />
	</svg>
);

export const UnderlineIcon = (props: IconProps) => (
	<svg aria-hidden="true" width={props.size ?? 17} height={props.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
		<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14" />
	</svg>
);

export const StrikeIcon = (props: IconProps) => (
	<svg aria-hidden="true" width={props.size ?? 17} height={props.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
		<path d="M17 6c-1-2-3-3-5-3-3 0-5 2-5 4 0 3 3 4 5 5M4 12h16M7 18c1 2 3 3 5 3 3 0 5-2 5-4 0-1-.4-2-1-2.5" />
	</svg>
);

export const DeleteSelectionIcon = (props: IconProps) => (
	<svg aria-hidden="true" width={props.size ?? 17} height={props.size ?? 17} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
		<line x1="6" y1="6" x2="18" y2="18" />
		<line x1="18" y1="6" x2="6" y2="18" />
	</svg>
);

export const MoveUpIcon = (props: IconProps) => (
	<svg aria-hidden="true" width={props.size ?? 15} height={props.size ?? 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
		<path d="M12 19V5" />
		<path d="m6 11 6-6 6 6" />
	</svg>
);

export const MoveDownIcon = (props: IconProps) => (
	<svg aria-hidden="true" width={props.size ?? 15} height={props.size ?? 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
		<path d="M12 5v14" />
		<path d="m6 13 6 6 6-6" />
	</svg>
);

export const CloseIcon = (props: IconProps) => (
	<svg aria-hidden="true" width={props.size ?? 15} height={props.size ?? 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
		<line x1="6" y1="6" x2="18" y2="18" />
		<line x1="18" y1="6" x2="6" y2="18" />
	</svg>
);
