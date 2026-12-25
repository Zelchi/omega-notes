import { BrowserWindow, Tray, Utils } from "electrobun/bun";

const window = new BrowserWindow({
	title: "Ômega Notes PoC",
	url: "views://mainview/index.html",
	frame: { width: 900, height: 650 },
	titleBarStyle: "hidden",
	transparent: true,
	hidden: true,
});
window.webview.on("dom-ready", () => window.show());
const tray = new Tray({ title: "Ômega Notes PoC", image: "", template: false, width: 22, height: 22 });
tray.setMenu([{ type: "normal", label: "Focus", action: "focus" }, { type: "divider" }, { type: "normal", label: "Quit", action: "quit" }]);
tray.on("tray-clicked", event => {
	const action = (event as { data?: { action?: string } }).data?.action;
	if (action === "focus") window.show();
	if (action === "quit") Utils.quit();
});
// Expose clipboard verification helpers for the PoC smoke script.
export const poc = { readClipboard: () => Utils.clipboardReadText(), writeClipboard: (text: string) => Utils.clipboardWriteText(text) };
