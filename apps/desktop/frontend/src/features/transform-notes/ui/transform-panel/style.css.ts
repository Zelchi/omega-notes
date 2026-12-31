import { windowLayout } from "@/shared/ui/window-layout";
import { motion } from "@/shared/ui/motion.css";
import { style } from "@vanilla-extract/css";
import { sidePanelFrame } from "@/shared/lib/side-panel-layout";

const button = style({
	display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7,
	minHeight: 32, padding: "6px 10px", border: "1px solid var(--border-strong)", borderRadius: 5,
	background: "var(--surface-input)", color: "var(--ink)", fontSize: 12, cursor: "pointer",
	selectors: { "&:hover": { background: "var(--surface-hover)" }, "&:disabled": { opacity: .45, cursor: "default" } },
});

export const styles = {
	panel: style({
		position: "fixed", isolation: "isolate", top: windowLayout.titlebarHeight + 1, left: 1, bottom: 1, zIndex: 8,
		...sidePanelFrame,
		background: "var(--surface-panel)", borderRight: "1px solid var(--border-strong)", overflow: "hidden",
	}),
	dropActive: style({ outline: "2px solid var(--focus)", outlineOffset: -3, background: "var(--surface-input)" }),
	body: style({ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: 16, gap: 14, minHeight: 0 }),
	header: style({ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, paddingBottom: 14, borderBottom: "1px solid var(--border-soft)" }),
	title: style({ margin: 0, fontSize: 15, fontWeight: 600 }),
	closeButton: style([button, { boxSizing: "border-box", width: 32, height: 32, minWidth: 32, padding: 0, flexShrink: 0 }]),
	content: style({ display: "flex", flex: 1, flexDirection: "column", minHeight: 0 }),
	actions: style({ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }),
	actionButton: style([button, {
		boxSizing: "border-box", width: "100%", fontSize: 12, fontWeight: 600,
	}]),
	modalBackdrop: style({
		...motion.fade,
		position: "fixed", inset: windowLayout.contentInset, overflow: "hidden", zIndex: 22,
		display: "grid", placeItems: "center", padding: 20, backgroundColor: "var(--overlay)",
	}),
	modal: style({
		...motion.dialog,
		position: "relative", isolation: "isolate", display: "grid", width: "min(360px, 100%)",
		gap: 17, padding: 20, backgroundColor: "var(--surface-panel)",
		border: "1px solid var(--border-strong)", borderRadius: 7, color: "var(--ink)",
	}),
	modalTitle: style({ margin: 0, fontSize: 15, fontWeight: 600 }),
	formatOptions: style({ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 7 }),
	modalActions: style({ display: "grid" }),
	modalButton: style({
		minHeight: 32, paddingInline: 11, border: "1px solid var(--border-strong)", borderRadius: 5,
		fontSize: 12, cursor: "pointer", color: "var(--button-cancel-fg)", backgroundColor: "var(--button-cancel-bg)",
		selectors: { "&:disabled": { opacity: 0.45, cursor: "default" } },
	}),
};
