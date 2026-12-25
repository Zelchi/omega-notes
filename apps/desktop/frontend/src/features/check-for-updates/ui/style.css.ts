import { keyframes, style } from "@vanilla-extract/css";

const installingProgress = keyframes({
	from: { height: "51%" },
	to: { height: "100%" },
});

export const styles = {
	row: style({ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20, width: "100%", minHeight: 40 }),
	version: style({ color: "var(--text-option)", fontSize: 12, whiteSpace: "nowrap" }),
	button: style({
		position: "relative",
		overflow: "hidden",
		isolation: "isolate",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 160,
		maxWidth: "55%",
		flexShrink: 0,
		minHeight: 34,
		padding: "7px 10px",
		fontSize: 12,
		whiteSpace: "nowrap",
		color: "var(--ink)",
		backgroundColor: "var(--surface-input)",
		border: "1px solid var(--border-strong)",
		borderRadius: 5,
		cursor: "pointer",
		selectors: {
			"&:hover:not(:disabled)": { backgroundColor: "var(--surface-hover)" },
			"&:disabled": { opacity: 0.65, cursor: "wait" },
			'&[aria-busy="true"]:disabled': { opacity: 1 },
			"&:focus-visible": { outline: "2px solid var(--focus)", outlineOffset: 2 },
		},
	}),
	progress: style({
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
		zIndex: 0,
		height: 0,
		backgroundColor: "var(--border-strong)",
		pointerEvents: "none",
		transition: "height 160ms ease-out",
	}),
	progressInstalling: style({
		animation: `${installingProgress} 2s cubic-bezier(0.22, 1, 0.36, 1) forwards`,
	}),
	label: style({ position: "relative", zIndex: 1 }),
};
