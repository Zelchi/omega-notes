import { windowLayout } from "@/shared/ui/window-layout";
import { globalStyle, keyframes, style } from "@vanilla-extract/css";

const cardRemoval = keyframes({
	"0%": { opacity: 1, transform: "scale(1)" },
	"100%": { opacity: 0, transform: "scale(0.85)" },
});

const button = style({
	boxSizing: "border-box", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7,
	minWidth: 32, minHeight: 32, padding: "6px 9px", border: "1px solid var(--border-strong)", borderRadius: 6,
	color: "var(--ink)", background: "var(--surface-input)", font: "inherit", fontSize: 12, cursor: "pointer",
	selectors: {
		"&:hover": { background: "var(--surface-hover)" },
		"&:disabled": { opacity: 0.45, cursor: "default" },
	},
});

export const styles = {
	panel: style({
		position: "fixed", isolation: "isolate", top: windowLayout.titlebarHeight + 1, right: 1, bottom: 1, zIndex: 7,
		boxSizing: "border-box", maxWidth: "calc(100vw - 24px)", overflow: "hidden",
		background: "var(--surface-panel)", borderLeft: "1px solid var(--border-strong)",
		transition: "width 100ms cubic-bezier(0.2, 0.7, 0.3, 1)",
	}),
	resizeHandle: style({
		position: "absolute", top: 0, left: 0, bottom: 0, zIndex: 3,
		display: "grid", placeItems: "center", width: 10, cursor: "ew-resize", touchAction: "none",
		selectors: {
			"&::after": {
				content: "", display: "block", width: 2, height: 32, borderRadius: 2,
				backgroundColor: "var(--border-strong)", opacity: 0.65,
				transition: "opacity 140ms ease, background-color 140ms ease",
			},
			"&:hover::after": { backgroundColor: "var(--ink)", opacity: 1 },
		},
	}),
	body: style({ boxSizing: "border-box", display: "flex", flexDirection: "column", width: "100%", height: "100%", minHeight: 0, padding: 16, gap: 12 }),
	header: style({ display: "flex", alignItems: "center", gap: 9, minHeight: 34, paddingBottom: 12, borderBottom: "1px solid var(--border-soft)" }),
	readerCompactHeader: style({ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 32px" }),
	readerSpreadHeader: style({ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)" }),
	readerHeaderStart: style({ display: "flex", alignItems: "center", gap: 9, minWidth: 0, flex: 1 }),
	readerHeaderClose: style({ justifySelf: "end" }),
	headerTitle: style({ flex: 1, minWidth: 0, margin: 0, overflow: "hidden", color: "var(--ink)", fontSize: 15, fontWeight: 650, textOverflow: "ellipsis", whiteSpace: "nowrap" }),
	button,
	iconButton: style([button, { width: 32, height: 32, padding: 0, flexShrink: 0 }]),
	content: style({ display: "flex", flex: 1, flexDirection: "column", minHeight: 0, gap: 12 }),
	searchBox: style({ display: "flex", alignItems: "center", flexShrink: 0, height: 34, gap: 7, padding: "0 9px", border: "1px solid var(--border-soft)", borderRadius: 6, color: "var(--muted)", background: "var(--surface-input)" }),
	searchInput: style({ width: "100%", minWidth: 0, border: 0, outline: 0, color: "var(--ink)", background: "transparent", font: "inherit", fontSize: 12 }),
	toolbar: style({ display: "flex", alignItems: "center", gap: 8 }),
	list: style({ display: "grid", alignContent: "start", gap: 8, flex: 1, minHeight: 0, overflow: "hidden", paddingLeft: 5, paddingRight: 5, transition: "grid-template-rows 180ms cubic-bezier(0.2, 0.7, 0.3, 1)" }),
	pagination: style({ display: "flex", flexShrink: 0, justifyContent: "center", gap: 8, paddingTop: 12, borderTop: "1px solid var(--border-soft)" }),
	forwardIcon: style({ display: "grid", transform: "scaleX(-1)" }),
	card: style({ boxSizing: "border-box", display: "flex", alignItems: "center", gap: 9, minWidth: 0, minHeight: 76, padding: 7, border: "1px solid var(--border-soft)", borderRadius: 7, background: "var(--surface-input)" }),
	cardLeaving: style({
		pointerEvents: "none",
		animation: `${cardRemoval} 180ms ease-in forwards`,
		"@media": { "(prefers-reduced-motion: reduce)": { animationDuration: "1ms" } },
	}),
	openDocument: style({ display: "flex", alignItems: "center", flex: 1, gap: 9, minWidth: 0, padding: 3, border: 0, color: "var(--ink)", background: "transparent", textAlign: "left", cursor: "pointer" }),
	cover: style({ boxSizing: "border-box", display: "grid", flex: "0 0 44px", width: 44, height: 60, placeItems: "center", overflow: "hidden", border: "1px solid var(--border-soft)", borderRadius: 3, color: "var(--muted)", background: "#fff" }),
	coverImage: style({ display: "block", width: "100%", height: "100%", objectFit: "contain" }),
	cardTitle: style({ minWidth: 0, overflow: "hidden", fontSize: 12, textOverflow: "ellipsis", whiteSpace: "nowrap" }),
	cardActions: style({ position: "relative", boxSizing: "border-box", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", alignSelf: "stretch", flex: "0 0 7px", width: 7, gap: 0, overflow: "hidden", marginRight: -7, borderLeft: "1px solid var(--border-soft)", transition: "width 210ms cubic-bezier(0.2, 0.7, 0.3, 1), flex-basis 210ms cubic-bezier(0.2, 0.7, 0.3, 1)" }),
	cardActionsHitArea: style({ cursor: "pointer" }),
	cardActionsOpen: style({
		width: 36,
		flexBasis: 36,
		padding: "2px 5px 2px 2px",
	}),
	cardAction: style({ boxSizing: "border-box", width: "100%", minWidth: 0, height: 0, minHeight: 0, flexShrink: 0, padding: 0, borderWidth: 0, borderRadius: 0, overflow: "hidden", opacity: 0, pointerEvents: "none", color: "var(--muted)", background: "transparent", transition: "height 210ms cubic-bezier(0.2, 0.7, 0.3, 1), opacity 180ms ease-out" }),
	cardActionVisible: style({ height: 28, minHeight: 28, borderWidth: 0, opacity: 1, pointerEvents: "auto" }),
	importForm: style({ display: "flex", alignItems: "center", gap: 5, minWidth: 0, flex: "0 0 auto" }),
	editForm: style({ display: "flex", flex: 1, alignItems: "center", gap: 5, minWidth: 0 }),
	textInput: style({ boxSizing: "border-box", width: "100%", minWidth: 0, height: 32, padding: "5px 8px", border: "1px solid var(--border-strong)", borderRadius: 5, outline: 0, color: "var(--ink)", background: "var(--surface-input)", font: "inherit", fontSize: 12 }),
	error: style({ margin: 0, color: "var(--danger)", fontSize: 12, lineHeight: 1.45 }),
	empty: style({ margin: "auto", padding: 24, color: "var(--muted)", fontSize: 12, textAlign: "center" }),
	readerToolbar: style({ display: "flex", alignItems: "center", justifyContent: "center", gap: 7, flexShrink: 0 }),
	pageLabel: style({ minWidth: 88, color: "var(--muted)", fontSize: 12, fontVariantNumeric: "tabular-nums", textAlign: "center" }),
	pageJumpButton: style({
		boxSizing: "border-box", display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 88, minHeight: 32,
		padding: "0 4px", border: "1px solid transparent", borderRadius: 5, color: "var(--muted)", background: "transparent",
		font: "inherit", fontSize: 12, fontVariantNumeric: "tabular-nums", textAlign: "center", cursor: "pointer",
		selectors: {
			"&:hover": { color: "var(--ink)", background: "var(--surface-hover)" },
			"&:disabled": { opacity: 0.45, cursor: "default", background: "transparent" },
		},
	}),
	pageJumpInput: style({
		boxSizing: "border-box", width: 88, minWidth: 88, height: 32, padding: "4px 6px", border: "1px solid var(--border-strong)",
		borderRadius: 5, outline: 0, color: "var(--ink)", background: "var(--surface-input)", font: "inherit", fontSize: 12,
		fontVariantNumeric: "tabular-nums", textAlign: "center", appearance: "textfield",
		selectors: { "&::-webkit-inner-spin-button, &::-webkit-outer-spin-button": { appearance: "none", margin: 0 } },
	}),
	readerScrollRoot: style({ position: "relative", display: "block", flex: 1, minHeight: 0, minWidth: 0, overflow: "hidden", borderRadius: 8, background: "transparent", marginLeft: -16, padding: "0 12px 12px 16px", vars: { "--omega-scrollbar-right": "0px", "--omega-scrollbar-bottom": "0px", "--omega-scrollbar-horizontal-left": "11px", "--omega-scrollbar-horizontal-right": "7px", "--omega-scrollbar-vertical-bottom": "7px" } }),
	readerSurface: style({ position: "relative", display: "block", width: "100%", height: "100%", overflow: "auto", overscrollBehavior: "contain" }),
	readerPanning: style({ cursor: "none" }),
	pageSpread: style({ display: "flex", alignItems: "center", justifyContent: "center", gap: 16, width: "fit-content", height: "fit-content", margin: "14px auto 0" }),
	pageFrame: style({ position: "relative", display: "grid", flex: "0 0 auto", width: "fit-content", height: "fit-content", placeItems: "center", border: "1px solid #d6d6d6", background: "#fff", boxShadow: "0 8px 28px rgb(0 0 0 / 20%)" }),
	canvas: style({ display: "block" }),
	highlightLayer: style({ position: "absolute", inset: 0, zIndex: 1, pointerEvents: "none" }),
	highlightMark: style({ position: "absolute", borderRadius: 2 }),
	highlightMarkSelected: style({ outline: "1px solid var(--ink)" }),
	textLayer: style({
		position: "absolute", inset: 0, zIndex: 2, overflow: "hidden", lineHeight: 1,
		textAlign: "initial", transformOrigin: "0 0", userSelect: "text", WebkitUserSelect: "text",
		vars: {
			"--scale-factor": "1",
			"--user-unit": "1",
			"--total-scale-factor": "calc(var(--scale-factor) * var(--user-unit))",
			"--scale-round-x": "1px",
			"--scale-round-y": "1px",
			"--min-font-size": "1",
			"--min-font-size-inv": "calc(1 / var(--min-font-size))",
			"--text-scale-factor": "calc(var(--total-scale-factor) * var(--min-font-size))",
		},
	}),
	contextMenu: style({
		position: "absolute", zIndex: 5, display: "grid", boxSizing: "border-box", width: 208, gap: 2, padding: 4,
		background: "var(--surface-panel)", border: "1px solid var(--border-strong)", borderRadius: 6,
	}),
	editHighlightMenu: style({ width: 236, gap: 9, padding: 9, maxHeight: "calc(100% - 16px)", overflowY: "auto" }),
	contextMenuButton: style({
		display: "flex", alignItems: "center", gap: 8, minHeight: 32, paddingInline: 9,
		color: "var(--ink)", background: "transparent", border: 0, borderRadius: 4,
		fontSize: 12, textAlign: "left", cursor: "pointer",
		selectors: { "&:hover:not(:disabled)": { background: "var(--surface-hover)" }, "&:disabled": { opacity: 0.45, cursor: "default" } },
	}),
	editHighlightTitle: style({ padding: "1px 5px 3px", color: "var(--ink)", fontSize: 12, fontWeight: 650 }),
	editHighlightField: style({ display: "grid", gap: 7, color: "var(--muted)", fontSize: 11 }),
	highlightColorOptions: style({ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, padding: "2px 4px 4px" }),
	highlightColorButton: style({
		boxSizing: "border-box", display: "grid", placeItems: "center", width: 21, height: 21, padding: 0,
		border: "1px solid rgb(0 0 0 / 25%)", borderRadius: 5, color: "#18181b", cursor: "pointer",
		selectors: { "&:disabled": { opacity: 0.5, cursor: "default" } },
	}),
	editHighlightActions: style({ display: "flex", justifyContent: "flex-end", gap: 4, paddingTop: 2 }),
	readerStatus: style({ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", padding: 12, borderRadius: 6, color: "var(--muted)", background: "var(--surface-panel)", fontSize: 12, textAlign: "center" }),
	highlightError: style({ margin: 0, color: "var(--danger)", fontSize: 11 }),
};

globalStyle(`${styles.canvas}`, { display: "block" });
globalStyle(`${styles.textLayer} :is(span, br)`, {
	color: "transparent", position: "absolute", whiteSpace: "pre", cursor: "text",
	transformOrigin: "0% 0%", userSelect: "text", WebkitUserSelect: "text",
});
globalStyle(`${styles.readerPanning} ${styles.textLayer} :is(span, br)`, { cursor: "inherit" });
globalStyle(`${styles.editHighlightActions} > button`, { minWidth: 0, paddingInline: 5, gap: 5, fontSize: 11, whiteSpace: "nowrap" });
globalStyle(`${styles.textLayer} > :not(.markedContent), ${styles.textLayer} .markedContent span:not(.markedContent)`, {
	zIndex: 1,
	vars: { "--font-height": "0", "--scale-x": "1", "--rotate": "0deg" },
	fontSize: "calc(var(--text-scale-factor) * var(--font-height))",
	transform: "rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv))",
});
globalStyle(`${styles.textLayer} ::selection`, { background: "rgb(52 120 246 / 28%)", color: "transparent" });
