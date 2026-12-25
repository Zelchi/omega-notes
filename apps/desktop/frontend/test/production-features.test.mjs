import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from './bun-test.mjs';

const source = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

test('note text context menu uses the clipboard contract and keeps Electrobun navigation restricted', async () => {
	const [node, controller, menu, editor, electrobun, ptBr, en] = await Promise.all([
		source('../src/pages/notes/ui/note-text-node/index.tsx'),
		source('../src/pages/notes/ui/note-text-node/controller.ts'),
		source('../src/pages/notes/ui/note-text-node/context-menu.ts'),
		source('../src/pages/notes/ui/note-canvas-editor/index.tsx'),
		source('../../app/electrobun/src/bun/index.ts'),
		source('../lang/pt-br.json').then(JSON.parse),
		source('../lang/en.json').then(JSON.parse),
	]);
	assert.match(node, /onContextMenu=\{contextMenu\.openContextMenu\}/);
	assert.match(menu, /readNoteClipboard\(clipboard, plainText, Boolean\(options\.onPasteImages\)\)/);
	assert.match(node, /props\.onOpenFind\(selectedText\)/);
	assert.match(editor, /onOpenFind=\{find\.show\}/);
	assert.match(controller, /readNoteClipboardEvent\(event\.clipboardData, pasteAsPlainText, Boolean\(props\.onPasteImages\)\)/);
	assert.match(controller, /pastedUrl\(text\)/);
	assert.equal(ptBr.noteContextPaste, 'Colar');
	assert.equal(ptBr.noteContextPastePlainText, 'Colar sem formatação');
	assert.equal(ptBr.noteContextSearchGoogle, 'Pesquisar no Google');
	assert.equal(ptBr.noteContextCopySelection, 'Copiar seleção');
	assert.equal(en.noteContextPaste, 'Paste');
	assert.equal(en.noteContextPastePlainText, 'Paste without formatting');
	assert.equal(en.noteContextSearchGoogle, 'Search Google');
	assert.equal(en.noteContextCopySelection, 'Copy selection');
	const findController = await source('../src/features/find-in-note/model/controller.ts');
	assert.match(findController, /const show = \(initialQuery\?: string\)/);
	assert.match(findController, /if \(initialQuery !== undefined\) setQuery\(initialQuery\)/);
	assert.match(electrobun, /navigationRules = JSON\.stringify\(\["\^\*", "views:\/\/mainview\/\*", "http:\/\/127\.0\.0\.1:\*\/\*"\]\)/);
	assert.match(electrobun, /will-navigate/);
});

test('Pomodoro and Kanban entry points and panels remain available in production', async () => {
	const titlebar = await source('../src/app/ui/window-titlebar/index.tsx');
	const app = await source('../src/app/index.tsx');
	assert.match(titlebar, /<Button class=\{cx\(styles\.button, styles\.kanbanButton\)\}[\s\S]*?aria-label=\{props\.t\("kanbanOpen"\)\}/);
	assert.match(titlebar, /<Button class=\{cx\(styles\.button, styles\.pomodoroButton\)\}[\s\S]*?aria-label=\{props\.t\("pomodoroOpen"\)\}/);
	assert.match(app, /<Show when=\{pomodoroMounted\(\)\}>[\s\S]*?<PomodoroPanel/);
	assert.match(app, /<Show when=\{kanbanMounted\(\)\}>[\s\S]*?<KanbanPanel/);
});

test('Kanban cards open their edit modal and show priority, title, and date without action buttons', async () => {
	const [panel, styles] = await Promise.all([
		source('../src/features/manage-kanban/ui/kanban-panel/index.tsx'),
		source('../src/features/manage-kanban/ui/kanban-panel/style.css.ts'),
	]);
	assert.match(panel, /onClick=\{\(\) => \{[\s\S]*?openDetails\(item\);\s*\}\}/);
	assert.match(panel, /<div class=\{styles\.cardTop\}>[\s\S]*?kanbanPriorityLabels\[item\.priority\][\s\S]*?<div class=\{styles\.cardTitle\}>\{item\.title\}<\/div>[\s\S]*?daysUntilDueDate\(dueDate\(\)\)[\s\S]*?\{daysUntil\}/);
	assert.doesNotMatch(panel, /formatDueDate|<Icon name="calendar"/);
	assert.match(panel, /onClick=\{\(\) => \{ deleteCard\(item\(\)\); closeDetails\(\); \}\}/);
	assert.doesNotMatch(panel, /styles\.cardActions|styles\.cardAction/);
	assert.match(styles, /cardTop: style\(\{ display: "grid"/);
	assert.match(styles, /gridColumn: 2[\s\S]*?textAlign: "center"/);
	assert.match(styles, /priorityBadge: style\(\{ gridColumn: 1, justifySelf: "start"/);
	assert.match(styles, /dueBadge: style\(\{ gridColumn: 3, justifySelf: "end"/);
});

test('PDF reader opens on the right as a Vault side panel with the shared backdrop', async () => {
	const [titlebar, app, visibility, panelStyle, panel, ptBr, en] = await Promise.all([
		source('../src/app/ui/window-titlebar/index.tsx'),
		source('../src/app/index.tsx'),
		source('../src/app/model/window-visibility.ts'),
		source('../src/features/manage-pdfs/ui/pdf-panel/style.css.ts'),
		source('../src/features/manage-pdfs/ui/pdf-panel/index.tsx'),
		source('../lang/pt-br.json').then(JSON.parse),
		source('../lang/en.json').then(JSON.parse),
	]);
	const pdfButtonPosition = titlebar.indexOf('runAppAction(props.onPdfs, "panel"');
	assert.ok(pdfButtonPosition > titlebar.indexOf('<div class={styles.right}>'));
	assert.ok(pdfButtonPosition > titlebar.indexOf('<div class={styles.controls}'));
	assert.match(app, /const PdfPanel = lazy\([\s\S]*?manage-pdfs\/ui\/pdf-panel/);
	assert.match(app, /<Show when=\{pdfsMounted\(\)\}>[\s\S]*?<PdfPanel/);
	assert.match(visibility, /pdfs: "right"/);
	assert.match(panelStyle, /top: windowLayout\.titlebarHeight \+ 1, right: 1, bottom: 1/);
	assert.match(panelStyle, /position: "absolute", top: 0, left: 0, bottom: 0/);
	assert.match(panel, /<AsciiBackdrop placement="modal" \/>/);
	assert.match(panelStyle, /readerSurface: style\([\s\S]*?background: "transparent"/);
	assert.match(panelStyle, /resizeHandle: style\(\{[\s\S]*?display: "grid", placeItems: "center", width: 10/);
	assert.match(panelStyle, /height: 32, borderRadius: 2,[\s\S]*?opacity: 0\.65/);
	assert.equal(ptBr.pdfLibraryTitle, 'Leitor');
	assert.equal(en.pdfLibraryTitle, 'Reader');
	assert.equal(ptBr.pdfHighlightSelection, 'Marcar');
	assert.equal(ptBr.pdfRemoveHighlight, 'Desmarcar');
	assert.equal(ptBr.pdfSearch, 'Pesquisar');
	assert.equal(ptBr.pdfEditHighlight, 'Editar');
	assert.equal(ptBr.pdfHighlightNoteSearch, 'Buscar nota…');
	assert.equal(en.pdfHighlightSelection, 'Mark');
	assert.equal(en.pdfRemoveHighlight, 'Unmark');
	assert.equal(en.pdfSearch, 'Search');
	assert.equal(en.pdfEditHighlight, 'Edit');
});

test('PDF panel animates its entrance and exit like the other side panels', async () => {
	const panel = await source('../src/features/manage-pdfs/ui/pdf-panel/index.tsx');
	assert.match(panel, /registerVisibilityAnimation\(element, \(\) => !props\.library\.open\(\), "panel"\)/);
});

test('PDF panel and reader controls use the shared sound-enabled Button', async () => {
	const [panel, reader] = await Promise.all([
		source('../src/features/manage-pdfs/ui/pdf-panel/index.tsx'),
		source('../src/features/manage-pdfs/ui/pdf-reader.tsx'),
	]);
	for (const source of [panel, reader]) {
		assert.match(source, /import Button from "@\/shared\/ui\/button"/);
		assert.doesNotMatch(source, /<button\b/);
	}
});

test('note renderers group adjacent Markdown list items into one list element', async () => {
	const [canvasRenderer, contentRenderer] = await Promise.all([
		source('../src/pages/notes/ui/note-canvas-editor/render-text.tsx'),
		source('../src/entities/note/ui/note-content-text.tsx'),
	]);
	for (const renderer of [canvasRenderer, contentRenderer]) {
		assert.match(renderer, /groupFormattedBlocks\(parseFormattedText\(/);
		assert.match(renderer, /<FormattedListView blocks=\{group\.blocks\}/);
	}
});

test('closing the PDF panel keeps its active reader mounted until returning to the library', async () => {
	const [app, panel, reader] = await Promise.all([
		source('../src/app/index.tsx'),
		source('../src/features/manage-pdfs/ui/pdf-panel/index.tsx'),
		source('../src/features/manage-pdfs/ui/pdf-reader.tsx'),
	]);
	assert.match(app, /const pdfPanelPresence = createPresence\(app\.pdfs\.open, 210\)\.present;\s*const pdfsMounted = \(\) => shouldKeepPdfPanelMounted\(pdfPanelPresence\(\), app\.pdfs\.openedId\(\)\);/);
	assert.match(app, /<Show when=\{pdfsMounted\(\)\}>/);
	assert.match(panel, /<Show when=\{activeDocument\(\)\} fallback=/);
	assert.match(panel, /onBack=\{\(\) => props\.library\.openDocument\(undefined\)\}/);
	assert.match(panel, /documentId=\{props\.library\.openedId\(\)!\}/);
	assert.match(reader, /createEffect\(on\(\(\) => \[props\.vaultId, props\.documentId\] as const/);
	assert.doesNotMatch(reader, /props\.open/);
});

test('canvas starts loading a note on pointer down before navigation commits', async () => {
	const [app, staticCanvas, dynamicCanvas, navigation] = await Promise.all([
		source('../src/app/index.tsx'),
		source('../src/pages/canvas/ui/graph-canvas/index.tsx'),
		source('../src/pages/canvas/ui/dynamic-graph/index.tsx'),
		source('../src/app/model/note-navigation.controller.ts'),
	]);
	assert.match(app, /onPreloadNote=\{\(noteId\) => \{ void app\.notes\.loadNote\(noteId\)\.catch\(\(\) => undefined\); \}\}/);
	assert.match(staticCanvas, /beginCanvasNotePointerInteraction\(\{[\s\S]*?shouldIgnoreClick: \(\) => graph\.shouldIgnoreClick\(event\),[\s\S]*?preloadNote: props\.onPreloadNote,[\s\S]*?beginGesture: \(\) => graph\.beginNodeDrag\(event, note\)/);
	assert.match(dynamicCanvas, /beginCanvasNotePointerInteraction\(\{[\s\S]*?isOnNote: hit,[\s\S]*?preloadNote: props\.onPreloadNote,[\s\S]*?beginGesture: \(\) => graph\.begin\(event, hit \? note\.id : undefined\)/);
	assert.match(navigation, /const \[saved, loadedNote\] = await Promise\.all\(\[notes\.flushSave\(\), noteLoad\]\)/);
});

test('PDF panel overlays page content without moving search and stays under modal layers', async () => {
	const [app, appStyle, panelStyle, searchStyle, deleteDialogStyle, mediaDialog] = await Promise.all([
		source('../src/app/index.tsx'),
		source('../src/app/style.css.ts'),
		source('../src/features/manage-pdfs/ui/pdf-panel/style.css.ts'),
		source('../src/app/ui/floating-search/style.css.ts'),
		source('../src/shared/ui/delete-confirmation-dialog/style.css.ts'),
		source('../src/pages/notes/ui/media-catalog-dialog/index.tsx'),
	]);
	assert.match(app, /<main class=\{styles\.main\} data-omega-main[^>]*>\s*<FloatingSearch/);
	assert.match(appStyle, /main: style\(\{[\s\S]*?zIndex: 1/);
	assert.match(searchStyle, /position: "absolute"[\s\S]*?left: "50%"[\s\S]*?zIndex: 5/);
	assert.match(panelStyle, /right: 1, bottom: 1, zIndex: 7/);
	assert.match(deleteDialogStyle, /position: "fixed"[^}]*zIndex: 22/);
	assert.match(mediaDialog, /data-omega-app-shell/);
});

test('PDF deletion uses the app confirmation dialog instead of a native dialog', async () => {
	const [panel, controller] = await Promise.all([
		source('../src/features/manage-pdfs/ui/pdf-panel/index.tsx'),
		source('../src/features/manage-pdfs/model/controller.ts'),
	]);
	assert.match(panel, /<DeleteConfirmationDialog/);
	assert.match(panel, /pdfDeleteConfirmation/);
	assert.match(panel, /pdfDeleteFailed/);
	assert.match(controller, /confirmRemoveDocument/);
	assert.doesNotMatch(controller, /import \{ confirm, open \}/);
});

test('PDF import title input stays at the start of the library content', async () => {
	const [panel, style] = await Promise.all([
		source('../src/features/manage-pdfs/ui/pdf-panel/index.tsx'),
		source('../src/features/manage-pdfs/ui/pdf-panel/style.css.ts'),
	]);
	assert.match(panel, /<form class=\{styles\.importForm\} onSubmit=\{event => \{ event\.preventDefault\(\); void props\.library\.importSelected\(\); \}\}>/);
	assert.ok(panel.indexOf('<form class={styles.importForm}') < panel.indexOf('<div class={styles.list}'));
	assert.match(style, /importForm: style\(\{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, flex: "0 0 auto" \}\)/);
});

test('PDF library paginates cards according to available height without a scrollbar', async () => {
	const panel = await source('../src/features/manage-pdfs/ui/pdf-panel/index.tsx');
	const style = await source('../src/features/manage-pdfs/ui/pdf-panel/style.css.ts');
	assert.match(panel, /observePdfLibraryPageSize\(element, value => setPageSize\(value\)\)/);
	assert.match(panel, /onCleanup\(\(\) => stopListObserver\?\.\(\)\)/);
	assert.match(panel, /<For each=\{visibleDocuments\(\)\}>/);
	assert.match(panel, /disabled=\{page\(\) === 0\}/);
	assert.match(panel, /disabled=\{page\(\) >= pageCount\(\) - 1\}/);
	assert.match(panel, /getPdfLibraryPageItems\(filteredDocuments\(\), page\(\), pageSize\(\)\)/);
	assert.match(panel, /min\(96px, calc/);
	assert.match(style, /list: style\(\{[^}]*overflow: "hidden"/);
});

test('PDF library search and page-jump controls use their behavior controllers', async () => {
	const panel = await source('../src/features/manage-pdfs/ui/pdf-panel/index.tsx');
	assert.match(panel, /filterPdfDocuments\(props\.library\.documents\(\), search\(\)\)/);
	assert.match(panel, /onInput=\{searchInput\}/);
	assert.match(panel, /createPdfLibrarySearchInputHandler\(setSearch, setPage\)/);
	assert.match(panel, /createPdfLibraryPageJumpController\(\{[\s\S]*?pageJumpOpen,[\s\S]*?pageJumpValue,[\s\S]*?setPage,/);
	assert.match(panel, /onClick=\{pageJump\.open\}/);
	assert.match(panel, /onInput=\{pageJumpInput\.input\} onBlur=\{pageJumpInput\.blur\}[\s\S]*?onKeyDown=\{pageJumpInput\.keyDown\}/);
});

test('PDF reader uses the shared custom scrollbar component', async () => {
	const [reader, style, scrollbarStyle] = await Promise.all([
		source('../src/features/manage-pdfs/ui/pdf-reader.tsx'),
		source('../src/features/manage-pdfs/ui/pdf-panel/style.css.ts'),
		source('../src/shared/ui/custom-scroll-area/style.css.ts'),
	]);
	assert.match(reader, /import \{ CustomScrollbars, useCustomScrollArea \} from "@\/shared\/ui\/custom-scroll-area"/);
	assert.match(reader, /const scroll = useCustomScrollArea\(\)/);
	assert.match(reader, /class=\{styles\.readerSurface\} ref=\{element => \{ host = element; scroll\.setViewport\(element\); \}\} data-omega-scroll-viewport=""/);
	assert.match(reader, /<CustomScrollbars scroll=\{scroll\} \/>/);
	assert.match(style, /readerScrollRoot: style\(\{[^}]*overflow: "hidden"[^}]*vars: \{ "--omega-scrollbar-right": "0px", "--omega-scrollbar-bottom": "0px", "--omega-scrollbar-horizontal-left": "11px", "--omega-scrollbar-horizontal-right": "7px", "--omega-scrollbar-vertical-bottom": "7px" \}/);
	assert.match(style, /readerSurface: style\(\{ position: "relative", display: "block", width: "100%", height: "100%", overflow: "auto", overscrollBehavior: "contain" \}\)/);
	assert.doesNotMatch(style, /::-webkit-scrollbar/);
	assert.match(scrollbarStyle, /horizontalTrack: style\(\{[\s\S]*?bottom: "var\(--omega-scrollbar-bottom, 4px\)"/);
});

test('PDF reader pointer lock pan uses the document pointer lock lifecycle', async () => {
	const reader = await source('../src/features/manage-pdfs/ui/pdf-reader.tsx');
	assert.match(reader, /installPdfReaderPointerLockPan/);
	assert.match(reader, /requestPointerLock/);
});

test('PDF highlight editor groups unmark with edit actions and centers color choices', async () => {
	const [reader, style] = await Promise.all([
		source('../src/features/manage-pdfs/ui/pdf-reader.tsx'),
		source('../src/features/manage-pdfs/ui/pdf-panel/style.css.ts'),
	]);
	const actionsStart = reader.indexOf('<div class={styles.editHighlightActions}>');
	const actionsEnd = reader.indexOf('</div>', actionsStart);
	const editActions = reader.slice(actionsStart, actionsEnd);
	assert.ok(actionsStart >= 0 && actionsEnd > actionsStart);
	assert.ok(editActions.indexOf('props.t("pdfRemoveHighlight")') < editActions.indexOf('props.t("cancel")'));
	assert.ok(editActions.indexOf('props.t("cancel")') < editActions.indexOf('props.t("save")'));
	assert.equal((reader.match(/props\.t\("pdfRemoveHighlight"\)/g) ?? []).length, 1);
	assert.match(reader, /<Show when=\{!menu\(\)\.highlightId\}>[\s\S]*?props\.t\("pdfHighlightSelection"\)/);
	assert.match(style, /highlightColorOptions: style\(\{ display: "flex", alignItems: "center", justifyContent: "center"/);
});

test('PDF page range label opens a bounded field for jumping to a page', async () => {
	const reader = await source('../src/features/manage-pdfs/ui/pdf-reader.tsx');
	assert.match(reader, /class=\{styles\.pageJumpButton\}[^]*?onClick=\{navigation\.openPageJump\}/);
	assert.match(reader, /class=\{styles\.pageJumpInput\}[^]*?type="number"[^]*?min="1"[^]*?max=\{pageCount\(\)\}/);
	assert.match(reader, /onInput=\{pageJumpInput\.input\}[\s\S]*?onBlur=\{pageJumpInput\.blur\}[\s\S]*?onKeyDown=\{pageJumpInput\.keyDown\}/);
});

test('PDF reader reserves a fixed right column for the close button in the compact header', async () => {
	const [reader, style] = await Promise.all([
		source('../src/features/manage-pdfs/ui/pdf-reader.tsx'),
		source('../src/features/manage-pdfs/ui/pdf-panel/style.css.ts'),
	]);
	assert.match(reader, /class=\{`\$\{styles\.header\} \$\{spreadEnabled\(\) \? styles\.readerSpreadHeader : styles\.readerCompactHeader\}`\}/);
	assert.match(style, /readerCompactHeader: style\(\{ display: "grid", gridTemplateColumns: "minmax\(0, 1fr\) 32px" \}\)/);
	assert.match(style, /readerHeaderStart: style\(\{[^}]*minWidth: 0, flex: 1 \}\)/);
	assert.match(style, /readerHeaderClose: style\(\{ justifySelf: "end" \}\)/);
	assert.match(style, /headerTitle: style\(\{ flex: 1, minWidth: 0,[^}]*textOverflow: "ellipsis"/);
});

test('chat selection context actions use concise localized labels', async () => {
	const [ptBr, en] = await Promise.all([
		source('../lang/pt-br.json').then(JSON.parse),
		source('../lang/en.json').then(JSON.parse),
	]);
	assert.equal(ptBr.aiSelectionAsk, 'Perguntar');
	assert.equal(ptBr.aiSelectionSearchGoogle, 'Pesquisar');
	assert.equal(en.aiSelectionAsk, 'Ask');
	assert.equal(en.aiSelectionSearchGoogle, 'Search');
});

test('Vault switcher occupies the titlebar center track instead of overlapping drag regions', async () => {
	const styles = await source('../src/app/ui/window-titlebar/style.css.ts');
	assert.match(styles, /vaultName: style\(\{[\s\S]*?gridColumn: 2,[\s\S]*?justifySelf: "center"/);
	assert.doesNotMatch(styles, /vaultName: style\(\{\s*position: "absolute"/);
});

test('Shift-clicking Pomodoro Play starts the timer and hides the main window', async () => {
	const [panel, app] = await Promise.all([
		source('../src/features/pomodoro/ui/pomodoro-panel/index.tsx'),
		source('../src/app/index.tsx'),
	]);
	assert.match(panel, /createPomodoroPlayHandler\(\{[\s\S]*?isRunning: props\.pomodoro\.running,[\s\S]*?pause: props\.pomodoro\.pause,[\s\S]*?start: props\.pomodoro\.start,[\s\S]*?hideWindow: props\.onHideWindow/);
	assert.match(panel, /onClick=\{toggleTimer\}/);
	assert.match(app, /<PomodoroPanel pomodoro=\{app\.pomodoro\} t=\{app\.t\} onHideWindow=\{app\.windowControls\.close\} \/>/);
});

test('Pomodoro focus completion can reveal a hidden window in the Electrobun host', async () => {
	const [pomodoro, app, windowApi, electrobun] = await Promise.all([
		source('../src/features/pomodoro/model/controller.ts'),
		source('../src/app/controller.ts'),
		source('../src/app/api/window.repository.ts'),
		source('../../app/electrobun/src/bun/index.ts'),
	]);
	assert.match(pomodoro, /playPhaseChange && phase\(\) !== snapshot\.phase\) \{\s*onPhaseEnd\?\.\(\)/);
	assert.match(app, /usePomodoro\(vaults\.activeVaultId, \(\) => \{\s*(?:if \(!preferences\.pomodoroEnabled\(\)\) return;\s*)?hideOtherWindows\("pomodoro"\);\s*pomodoro\.setOpen\(true\);\s*void showMainWindowIfHidden\(\)/);
	assert.match(windowApi, /isDesktopRuntime\(\) && !\(await isMainWindowVisible\(\)\)\) await showMainWindow\(\)/);
	assert.match(electrobun, /case "window_is_visible": return mainWindow\?\.isVisible\(\) \?\? false;/);
});

test('Chat scroll position updates do not retrigger automatic follow-to-bottom', async () => {
	const chat = await source('../src/features/chat-with-ai/ui/ai-chat-panel/index.tsx');
	assert.match(chat, /observeChatMessageScroll\(\{[\s\S]*?readMessages: \(\) => props\.aiChat\.chat\(\)\.messages,[\s\S]*?readBusy: \(\) => props\.aiChat\.chat\(\)\.busy,[\s\S]*?readView: props\.aiChat\.messageView,[\s\S]*?getViewport: \(\) => messages/);
});

test('tray Exit saves before calling the native app exit command', async () => {
	const [controls, electrobun] = await Promise.all([
		source('../src/app/model/window-controls.controller.ts'),
		source('../../app/electrobun/src/bun/index.ts'),
	]);
	const exit = controls.slice(controls.indexOf('const exit ='), controls.indexOf('\n\t};', controls.indexOf('const exit =')));
	assert.match(exit, /await beforeClose\(\)/);
	assert.match(exit, /await exitMainApp\(\)/);
	assert.doesNotMatch(exit, /if\s*\([^)]*beforeClose/);
	assert.doesNotMatch(exit, /confirmClose\(/);
	assert.doesNotMatch(exit, /showMainWindow\(\)|closeWindow\(\)/);
	assert.match(electrobun, /case "exit_main_app": await quit\(\); return undefined;/);
	assert.match(electrobun, /Promise\.race\(\[\s*backend\?\.stop\(\)\.catch\(console\.error\),\s*new Promise\(resolve => setTimeout\(resolve, 5000\)\),/);
	assert.match(electrobun, /Utils\.quit\(\)/);
});

test('Electrobun tray visibility follows every app-driven window show or hide', async () => {
	const electrobun = await source('../../app/electrobun/src/bun/index.ts');
	assert.match(electrobun, /const showWindow = \(\): void => \{[\s\S]*?trayController\?\.setVisible\(true\);/);
	assert.match(electrobun, /const hideWindow = \(\): void => \{[\s\S]*?trayController\?\.setVisible\(false\);/);
	assert.match(electrobun, /case "hide_main_window": hideWindow\(\); return undefined;/);
	assert.match(electrobun, /case "show_main_window": showWindow\(\); return undefined;/);
});

test('unified backend updater installs and relaunches across platforms through Electrobun', async () => {
	const [updates, electrobun] = await Promise.all([
		source('../src/features/check-for-updates/api/updates.repository.ts'),
		source('../../app/electrobun/src/bun/index.ts'),
	]);
	assert.match(updates, /invoke\('updater_install', \{ version: update\.version \}\)/);
	assert.doesNotMatch(updates, /@tauri-apps\/plugin-updater/);
	assert.match(electrobun, /case "updater_install":[\s\S]*?shouldRelaunchAfterInstall\(\)[\s\S]*?installAndRelaunch\(/);
});

test('startup centering is labeled as camera centering and does not move notes', async () => {
	const [ptBr, en, graph] = await Promise.all([
		source('../lang/pt-br.json'),
		source('../lang/en.json'),
		source('../src/pages/canvas/ui/graph-canvas/controller.ts'),
	]);
	const centerCamera = graph.match(/if \(props\.centerOnMount\) \{([\s\S]*?)\n\t\t\}/)?.[1];
	assert.equal(JSON.parse(ptBr).centerCanvasOnLaunch, 'Centralizar câmera');
	assert.equal(JSON.parse(en).centerCanvasOnLaunch, 'Center camera on launch');
	assert.ok(centerCamera);
	assert.match(centerCamera, /getCanvasStartupView\(rect, scale, bounds, \{ width: HOME_WIDTH, height: HOME_HEIGHT \}\)/);
	assert.match(centerCamera, /setView\(getCanvasStartupView/);
	assert.doesNotMatch(centerCamera, /setPositions\(/);
});

test('canvas mounts only after a successful full vault load', async () => {
	const app = await source('../src/app/index.tsx');
	assert.match(app, /ready=\{app\.notes\.hasLoadedVault\(\)\}/);
});

test('Pomodoro and Kanban shortcuts are configurable and Kanban is available in production', async () => {
	const [titlebar, app, controller, settings] = await Promise.all([
		source('../src/app/ui/window-titlebar/index.tsx'),
		source('../src/app/index.tsx'),
		source('../src/app/controller.ts'),
		source('../src/features/change-preferences/ui/settings-dialog/index.tsx'),
	]);
	assert.doesNotMatch(titlebar, /import\.meta\.env\.DEV/);
	assert.match(titlebar, /aria-keyshortcuts=\{props\.kanbanShortcut\}/);
	assert.match(app, /createPresence\(app\.kanban\.open, 210\)/);
	assert.match(app, /<Show when=\{kanbanMounted\(\)\}>[\s\S]*?<KanbanPanel/);
	assert.match(controller, /const toggleKanban = \(\) => \{\s*if \(!preferences\.kanbanEnabled\(\) \|\| !vaults\.activeVaultId\(\)\) return/);
	assert.match(controller, /preferences\.pomodoroEnabled\(\) && matchesKeyboardShortcut\(event, preferences\.pomodoroShortcut\(\)\)/);
	assert.match(controller, /preferences\.kanbanEnabled\(\) && matchesKeyboardShortcut\(event, preferences\.kanbanShortcut\(\)\)/);
	assert.match(settings, /value=\{props\.pomodoroShortcut\} onChange=\{props\.onPomodoroShortcutChange\}/);
	assert.match(settings, /value=\{props\.kanbanShortcut\} onChange=\{props\.onKanbanShortcutChange\}/);
});

test('Features settings toggle Pomodoro, Kanban, PDF and AI features', async () => {
	const [settings, aiToggle, controller, titlebar, tray, electrobunTray, pt, en] = await Promise.all([
		source('../src/features/change-preferences/ui/settings-dialog/index.tsx'),
		source('../src/features/change-preferences/ui/settings-dialog/ai-features-toggle.tsx'),
		source('../src/app/controller.ts'),
		source('../src/app/ui/window-titlebar/index.tsx'),
		source('../src/app/api/tray.repository.ts'),
		source('../../app/electrobun/src/bun/tray.ts'),
		source('../lang/pt-br.json'),
		source('../lang/en.json'),
	]);
	assert.match(settings, /id: "features", label: "settingsCategoryFeatures"/);
	assert.match(settings, /props\.category\(\) === "features"/);
	assert.doesNotMatch(settings, /settings-category-|selectedCategory\(\)/);
	assert.match(settings, /onPomodoroEnabledChange/);
	assert.match(settings, /onKanbanEnabledChange/);
	assert.match(settings, /pdfFeature/);
	assert.match(settings, /onPdfEnabledChange/);
	assert.match(settings, /<AiFeaturesToggle/);
	assert.doesNotMatch(settings, /gambiarra/i);
	assert.doesNotMatch(aiToggle, /gambiarra|LongPress/i);
	assert.match(controller, /if \(!preferences\.kanbanEnabled\(\)\) kanban\.setOpen\(false\)/);
	assert.match(controller, /if \(!preferences\.pomodoroEnabled\(\)\) \{/);
	assert.match(titlebar, /<Show when=\{props\.kanbanEnabled\}>/);
	assert.match(titlebar, /<Show when=\{props\.pomodoroEnabled\}>/);
	assert.match(titlebar, /<Show when=\{props\.pdfEnabled\}>/);
	assert.match(controller, /if \(!preferences\.pdfEnabled\(\)\) \{/);
	assert.match(controller, /if \(!preferences\.pdfEnabled\(\) \|\| !vaults\.activeVaultId\(\)\) return/);
	assert.match(pt, /"pdfFeature": "Leitor de PDF"/);
	assert.match(en, /"pdfFeature": "PDF Reader"/);
	assert.match(tray, /pomodoroEnabled: boolean/);
	assert.match(electrobunTray, /enabled: this\.pomodoroEnabled/);
	assert.match(electrobunTray, /"pomodoroEnabled"/);
	assert.equal(JSON.parse(pt).settingsCategoryFeatures, 'Features');
	assert.equal(JSON.parse(en).settingsCategoryFeatures, 'Features');
});

test('Electrobun enforces one app instance and focuses the existing window', async () => {
	const [electrobun, singleInstance] = await Promise.all([
		source('../../app/electrobun/src/bun/index.ts'),
		source('../../app/electrobun/src/bun/single-instance.ts'),
	]);
	assert.match(electrobun, /acquireSingleInstance\(\{[\s\S]*?onFocus: \(\) => \{ if \(mainWindow\) showWindow\(\); \}/);
	assert.match(electrobun, /if \(!instance\.acquired\) \{\s*process\.exit\(0\);/);
	assert.ok(electrobun.indexOf('acquireSingleInstance(') < electrobun.indexOf('new Tray('));
	assert.match(singleInstance, /SHOW/);
});

test('Kanban card details link to notes instead of exposing a description', async () => {
	const kanban = await source('../src/features/manage-kanban/ui/kanban-panel/index.tsx');
	assert.match(kanban, /const draft = createKanbanDetailsDraft\(item, resolveNoteQuery\)/);
	assert.match(kanban, /setDetailsId\(draft\.id\);[\s\S]*?setNoteQueryDraft\(draft\.noteQuery\);[\s\S]*?setPriorityDraft\(draft\.priority\);/);
	assert.match(kanban, /props\.t\("kanbanLinkedNote"\)/);
	assert.match(kanban, /props\.onCreateNote\(noteTitle\)/);
	assert.match(kanban, /props\.onOpenNote\(note\(\)\)/);
	assert.match(kanban, /<Dropdown ariaLabel=\{props\.t\("kanbanPriority"\)\} value=\{priorityDraft\(\)\} placeholder="—"/);
	assert.match(kanban, /options=\{kanbanPriorities\.filter\(priority => priority !== "none"\)\.map\(priority =>/);
	assert.match(kanban, /<Portal>/);
	assert.match(kanban, /<CustomScrollArea ariaLabel=\{props\.t\("kanbanLinkedNote"\)\}/);
	assert.match(kanban, /createBackdropDismiss\(closeDetails\)/);
	assert.match(kanban, /<Portal mount=\{document\.querySelector\("\[data-omega-app-shell\]"\) \?\? document\.body\}>/);
	assert.match(kanban, /<AsciiBackdrop placement="modal" \/>/);
	assert.match(kanban, /registerVisibilityAnimation\(element, detailPresence\.exiting, "dialog"\)/);
	assert.match(kanban, /role="dialog" aria-modal="true" aria-labelledby=\{detailHeadingId\}/);
	assert.match(kanban, /window\.addEventListener\("keydown", escape, true\)/);
	assert.doesNotMatch(kanban, /descriptionDraft|kanbanDescription|cardDescription/);
	assert.match(kanban, /props\.t\("kanbanPriority"\)/);
	assert.match(kanban, /type="date"/);
	assert.match(kanban, /props\.t\("kanbanLabels"\)/);
	assert.match(kanban, /onSubmit=\{event => void saveDetails\(event\)\}/);
});

test('media catalog offers confirmed global deletion from the right-click menu', async () => {
	const [catalog, view, backend, command] = await Promise.all([
		source('../src/pages/notes/ui/media-catalog-dialog/controller.ts'),
		source('../src/pages/notes/ui/media-catalog-dialog/index.tsx'),
		source('../../backend/src/images/service.blood'),
		source('../../backend/src/protocol/dispatch.blood'),
	]);
	assert.match(view, /onContextMenu=\{\(event\) => props\.catalog\.openContextMenu\(media, event/);
	assert.match(view, /data-media-context-menu/);
	assert.match(catalog, /setConfirmationMedia\(target\)/);
	assert.match(catalog, /await props\.onDeleteMedia\(target\.mediaType, target\.mediaId\)/);
	assert.match(catalog, /mediaType: "audio", mediaId: source\.audioId/);
	assert.match(catalog, /mediaType: "video", mediaId: source\.videoId/);
	assert.match(view, /<DeleteConfirmationDialog/);
	assert.match(view, /onConfirm=\{props\.catalog\.confirmMediaDeletion\}/);
	assert.doesNotMatch(catalog + view, /\b(?:confirm|alert)\s*\(/);
	assert.match(backend, /remove_media_reference_from_note_file/);
	assert.match(backend, /delete_media_from_all_vaults/);
	assert.match(command, /if command == "delete_note_media"/);
});

test('vault deletion uses the shared confirmation dialog and its destructive style', async () => {
	const [vaultDialog, sharedDialog, sharedStyle] = await Promise.all([
		source('../src/features/manage-vault/ui/vault-dialog/index.tsx'),
		source('../src/shared/ui/delete-confirmation-dialog/index.tsx'),
		source('../src/shared/ui/delete-confirmation-dialog/style.css.ts'),
	]);
	assert.match(vaultDialog, /import DeleteConfirmationDialog from "@\/shared\/ui\/delete-confirmation-dialog"/);
	assert.match(vaultDialog, /<DeleteConfirmationDialog[\s\S]*?message=\{props\.t\("deleteVaultConfirmation"\)\}/);
	assert.doesNotMatch(vaultDialog, /styles\.(?:confirmBackdrop|confirmDialog|deleteConfirm)/);
	assert.match(sharedDialog, /<h2 class=\{styles\.title\}/);
	assert.match(sharedStyle, /backgroundColor: "var\(--danger-hover\)"/);
});

test('delete confirmation keeps its message visible while the dialog exits', async () => {
	const dialog = await source('../src/shared/ui/delete-confirmation-dialog/index.tsx');
	assert.match(dialog, /createMemo<string>\(previous => retainExitingMessage\(props\.open, props\.message, previous\)\)/);
	assert.match(dialog, /<p class=\{styles\.message\} id=\{messageId\}>\{message\(\)\}<\/p>/);
});

test('Kanban lanes keep equal horizontal padding beside the overlay scrollbar', async () => {
	const kanban = await source('../src/features/manage-kanban/ui/kanban-panel/index.tsx');
	const style = await source('../src/features/manage-kanban/ui/kanban-panel/style.css.ts');
	assert.match(kanban, /viewportStyle=\{\{ padding: "2px 12px 12px" \}\}/);
	assert.match(style, /toolbar: style\(\{[^}]*paddingInline: 12[^}]*\}\)/);
});

test('vault name filters the list without reordering a partial result', async () => {
	const dialog = await source('../src/features/manage-vault/ui/vault-dialog/index.tsx');
	assert.match(dialog, /const search = \(\) => state\.name\(\)\.trim\(\)/);
	assert.match(dialog, /filterVaultsByName\(reorder\.vaults\(\), search\(\)\)/);
	assert.match(dialog, /!state\.deleteConfirmationVisible\(\) && !search\(\)\.trim\(\)/);
	assert.match(dialog, /setDisplayedDetails\(cachedDetails\)/);
	assert.match(dialog, /<For each=\{visibleVaults\(\)\}>/);
	assert.match(dialog, /new ResizeObserver\(update\)/);
});

test('reopening the vault dialog targets the active vault and reveals its page', async () => {
	const controller = await source('../src/features/manage-vault/model/vaults.controller.ts');
	const dialog = await source('../src/features/manage-vault/ui/vault-dialog/index.tsx');
	assert.match(controller, /setDialogOpen\(false\);\s*setSelectedVaultId\(activeVaultId\(\)\);\s*setName\(""\)/);
	assert.match(controller, /setSelectedVaultId\(activeVaultId\(\) \?\? list\[0\]\?\.id\)/);
	assert.match(dialog, /getVaultPageForSelection\(filteredVaults\(\), state\.selectedVaultId\(\), size\)/);
});

test('Pomodoro tasks and input keep equal side spacing with or without the overlay scrollbar', async () => {
	const panel = await source('../src/features/pomodoro/ui/pomodoro-panel/index.tsx');
	const style = await source('../src/features/pomodoro/ui/pomodoro-panel/style.css.ts');
	assert.match(panel, /viewportStyle=\{\{ padding: "2px 20px 10px" \}\}/);
	assert.match(style, /taskForm: style\(\{[^}]*margin: "0 20px"/);
});

test('Kanban priority filter uses the shared dropdown component', async () => {
	const kanban = await source('../src/features/manage-kanban/ui/kanban-panel/index.tsx');
	assert.match(kanban, /import Dropdown from "@\/shared\/ui\/dropdown"/);
	assert.match(kanban, /<Dropdown ariaLabel=\{props\.t\("kanbanPriority"\)\} value=\{priorityFilter\(\)\}/);
	assert.match(kanban, /kanbanPriorities\.filter\(priority => priority !== "none"\)/);
	assert.match(kanban, /onChange=\{value => setPriorityFilter\(value as KanbanPriority \| "all"\)\}/);
});

test('Kanban WIP editor opens from the count and zero means unlimited', async () => {
	const kanban = await source('../src/features/manage-kanban/ui/kanban-panel/index.tsx');
	assert.match(kanban, /<Show when=\{wipEditorStatus\(\) === status\} fallback=\{[\s\S]*?<Button class=\{styles\.count\}/);
	assert.match(kanban, /<input class=\{styles\.wipInput\}[\s\S]*?onBlur=\{event => wipEditor\.finish\(status, event\.currentTarget\)\}/);
	assert.match(kanban, /document\.addEventListener\("pointerdown", commitWipEditorOutside, true\)/);
	assert.match(kanban, /wipEditor\.commitOutside\(event\.target\)/);
	assert.match(kanban, /createKanbanWipEditorHandlers\(\{[\s\S]*?readStatus: wipEditorStatus,[\s\S]*?readInput: \(\) => wipInputElement,[\s\S]*?setLimit: \(status, limit\) => props\.kanban\.setWipLimit\(status, limit\)/);
	assert.doesNotMatch(kanban, /styles\.wipEditor/);
	assert.doesNotMatch(kanban, /Icon name="sliders"/);
	assert.match(kanban, /type="number" min="0"/);
});

test('empty Kanban lanes do not show an empty-state message or placeholder', async () => {
	const kanban = await source('../src/features/manage-kanban/ui/kanban-panel/index.tsx');
	assert.doesNotMatch(kanban, /kanbanEmpty|styles\.empty/);
});

test('multi-column Kanban lanes stretch to the available height', async () => {
	const style = await source('../src/features/manage-kanban/ui/kanban-panel/style.css.ts');
	assert.match(style, /lanesFive: style\(\{ height: "100%", gridTemplateColumns: `repeat\(\$\{kanbanStatuses\.length\}, minmax\(0, 1fr\)\)`, alignContent: "stretch" \}\)/);
	assert.match(style, /lane: style\(\{\s*display: "grid",\s*alignContent: "start"/);
});

test('Kanban uses only a temporary drag insertion gap, not permanent empty slots', async () => {
	const [kanban, style] = await Promise.all([
		source('../src/features/manage-kanban/ui/kanban-panel/index.tsx'),
		source('../src/features/manage-kanban/ui/kanban-panel/style.css.ts'),
	]);
	assert.doesNotMatch(kanban, /kanbanSlotCount|slotPositions|positionSlot/);
	assert.doesNotMatch(kanban, /draggedItem/);
	assert.match(kanban, /dropPlaceholder\(\)/);
	assert.match(kanban, /getKanbanDropPosition\(cards, clientY, card => card\.getBoundingClientRect\(\)\)/);
	assert.match(kanban, /draggable=\{false\}/);
	assert.match(kanban, /onPointerDown=\{event => startDrag\(event, item\)\}/);
	assert.match(kanban, /installKanbanCardDragListeners\(\{[\s\S]*?move: moveCardDrag,[\s\S]*?up: finishCardDrag,[\s\S]*?cancel: cancelCardDrag,[\s\S]*?blur: cancelDragOnBlur/);
	assert.match(kanban, /stopCardDragListeners\?\.\(\)/);
	assert.match(kanban, /hasKanbanDragThreshold\(drag\.startX, drag\.startY, event\.clientX, event\.clientY\)/);
	assert.match(kanban, /drag\.source\.cloneNode\(true\)/);
	assert.match(kanban, /cardDrag\?\.preview\?\.remove\(\)/);
	assert.doesNotMatch(kanban, /onDragStart|onDragOver|onDrop|setDragImage|dataTransfer/);
	assert.match(kanban, /document\.documentElement\.classList\.toggle\(styles\.dragging, Boolean\(draggedId\(\)\)\)/);
	assert.match(kanban, /document\.documentElement\.classList\.remove\(styles\.dragging\)/);
	assert.match(style, /const dragging = style\(\{ cursor: "none" \}\)/);
	assert.match(style, /globalStyle\(`\$\{dragging\}, \$\{dragging\} \*`, \{ cursor: "none !important" \}\)/);
	assert.match(style, /dragPreview: style\(\{ position: "fixed", zIndex: 20, pointerEvents: "none", opacity: 0\.92/);
	assert.match(style, /draggedSource: style\(\{ position: "absolute"/);
	assert.match(style, /dropPlaceholder: style\(\{ boxSizing: "border-box", width: "100%", minHeight: 56, pointerEvents: "none" \}\)/);
});

test('frontend globally suppresses browser default focus outlines', async () => {
	const css = await source('../src/index.css');
	assert.match(css, /\*:focus\s*\{\s*outline:\s*none;/);
});

test('left-clicking the right edge of a vault row toggles its actions without selecting it', async () => {
	const [dialog, style] = await Promise.all([
		source('../src/features/manage-vault/ui/vault-dialog/index.tsx'),
		source('../src/features/manage-vault/ui/vault-dialog/style.css.ts'),
	]);
	assert.match(dialog, /handleVaultActionsBackgroundClick\(event, \(\) => \{/);
	assert.match(style, /vaultActionsHitArea: style\(\{[^}]*paddingRight: 0[^}]*cursor: "pointer"[^}]*\}\)/);
	assert.match(style, /"&:hover:not\(:has\(button:hover\)\)::after": \{ backgroundColor: "var\(--surface-hover\)" \}/);
	const vaultActionsStyle = style.match(/vaultActions: style\(\{([\s\S]*?)\n\t\}\),/)?.[1] ?? "";
	assert.doesNotMatch(vaultActionsStyle, /:hover/);
});

test('vault edit and delete actions do not change their background on hover', async () => {
	const [dialog, style] = await Promise.all([
		source('../src/features/manage-vault/ui/vault-dialog/index.tsx'),
		source('../src/features/manage-vault/ui/vault-dialog/style.css.ts'),
	]);
	assert.equal((dialog.match(/class=\{cx\(styles\.iconAction, styles\.vaultActionNoBackground\)\}/g) ?? []).length, 2);
	assert.match(style, /"&:hover": \{ color: "var\(--ink\)", backgroundColor: "var\(--surface-hover\)" \}/);
	assert.doesNotMatch(style, /"&:has\(button:hover\)"/);
	assert.match(style, /vaultActionNoBackground: style\(\{\s*selectors: \{ "&&:hover": \{ backgroundColor: "transparent" \} \}/);
});

test('Kanban width transition remains active when window resizing moves it to another session', async () => {
	const [panel, style] = await Promise.all([
		source('../src/features/manage-kanban/ui/kanban-panel/index.tsx'),
		source('../src/features/manage-kanban/ui/kanban-panel/style.css.ts'),
	]);
	assert.match(style, /transition: "width 100ms cubic-bezier\(0\.2, 0\.7, 0\.3, 1\)"/);
	assert.doesNotMatch(style, /panelWindowResizing|transition: "none"/);
	assert.doesNotMatch(panel, /windowResizing|panelWindowResizing/);
	assert.match(panel, /resizeKanbanPanelForViewport/);
});

test('static note locks are exposed and excluded from dragging and auto-separation', async () => {
	const [canvas, controller, style] = await Promise.all([
		source('../src/pages/canvas/ui/graph-canvas/index.tsx'),
		source('../src/pages/canvas/ui/graph-canvas/controller.ts'),
		source('../src/pages/canvas/ui/graph-canvas/style.css.ts'),
	]);
	assert.match(canvas, /graph\.toggleNoteLock\(current\.id\)/);
	assert.match(canvas, /graph\.areLockTargetsLocked\(menu\(\)\.noteId\)/);
	assert.match(canvas, /styles\.lockedBubble/);
	assert.doesNotMatch(canvas, /lockBadge/);
	assert.match(style, /lockedBubble: style\(\{[\s\S]*?borderColor: "var\(--ink\)"/);
	assert.match(controller, /if \(isLocked\(note\.id\)\) \{ setSelectedIds\(new Set\(\[note\.id\]\)\); return; \}/);
	assert.match(controller, /const locked = new Set\(lockedNoteIds\(\)\);[\s\S]*?pushStaticNodes\(current, layoutNodes\(\), dragged, locked,/);
	assert.match(controller, /separateStaticNodes\(changed \? next : current, nodes, priority, new Set\(nextLockedNoteIds\)\)/);
});

test('Lo-fi radio controls remain in Pomodoro while its player lives for the app lifetime', async () => {
	const [titlebar, app, pomodoro, player, controller] = await Promise.all([
		source('../src/app/ui/window-titlebar/index.tsx'),
		source('../src/app/index.tsx'),
		source('../src/features/pomodoro/ui/pomodoro-panel/index.tsx'),
		source('../src/features/lofi-player/model/player.tsx'),
		source('../src/app/controller.ts'),
	]);
	assert.ok(pomodoro.indexOf('<LofiPlayerPanel') < pomodoro.indexOf('<section class={styles.timer}'));
	assert.match(app, /const AppView: Component = \(\) => \{\s*const app = useAppController\(\)/);
	assert.match(app, /const App: Component = \(\) => <LofiPlayerProvider><AppView \/><\/LofiPlayerProvider>/);
	assert.match(player, /<audio/);
	assert.match(player, /onCleanup\(\(\) => \{[\s\S]*?cancelAudio\(\)/);
	assert.match(player, /isNoteMediaPlaying\(\) \|\| muted\(\) \|\| pomodoroMuted\(\) \? 0 : volume\(\)/);
	assert.match(player, /audio\.volume = effectiveVolume\(\)/);
	assert.match(controller, /lofiPlayer\.setPomodoroMuted\(pomodoro\.muteLofi\(\)\)/);
	assert.doesNotMatch(app, /MusicPlayerPanel|musicOpen|onMusic/);
	assert.doesNotMatch(titlebar, /musicPlayerOpen|musicButton|onMusic/);
});

test('tray menu presents Play/Pause while starting playback or toggling mute', async () => {
	const [tray, controller, player, electrobunTray, pt, en] = await Promise.all([
		source('../src/app/api/tray.repository.ts'),
		source('../src/app/controller.ts'),
		source('../src/features/lofi-player/model/player.tsx'),
		source('../../app/electrobun/src/bun/tray.ts'),
		source('../lang/pt-br.json').then(JSON.parse),
		source('../lang/en.json').then(JSON.parse),
	]);
	assert.match(tray, /"music-play-pause" \| "music-next"/);
	assert.match(controller, /if \(lofiPlayer\.isActive\(\)\) \{ lofiPlayer\.toggleMute\(\); return; \}/);
	assert.match(controller, /if \(lofiPlayer\.muted\(\)\) lofiPlayer\.toggleMute\(\);\s*lofiPlayer\.togglePlayback\(\)/);
	assert.match(controller, /case "music-play-pause": toggleTrayMusic\(\)/);
	assert.match(controller, /case "music-next": lofiPlayer\.nextSource\(\)/);
	assert.match(player, /isNoteMediaPlaying\(\) \|\| muted\(\) \|\| pomodoroMuted\(\) \? 0 : volume\(\)/);
	assert.match(electrobunTray, /musicPlaying: this\.musicPlaying/);
	assert.match(electrobunTray, /music: state\.musicPlaying \? labels\.musicPause : labels\.musicPlay/);
	assert.match(electrobunTray, /"music-play-pause"/);
	assert.match(electrobunTray, /"music-next"/);
	assert.equal(pt.musicPlayerPlay, 'Reproduzir música');
	assert.equal(pt.musicPlayerPause, 'Pausar música');
	assert.equal(en.musicPlayerPlay, 'Play music');
	assert.equal(en.musicPlayerPause, 'Pause music');
	assert.doesNotMatch([tray, controller, electrobunTray].join(''), /music-toggle-mute|musicMuted|musicMute|musicUnmute/);
	assert.equal(pt.trayPomodoroStart, 'Iniciar relógio');
	assert.equal(pt.trayPomodoroPause, 'Pausar relógio');
	assert.equal(pt.trayPomodoroReset, 'Reiniciar relógio');
	assert.equal(en.trayPomodoroStart, 'Start timer');
	assert.equal(en.trayPomodoroReset, 'Reset timer');
	assert.doesNotMatch(tray, /pomodoro-next/);
	assert.doesNotMatch(electrobunTray, /pomodoro-next/);
});

test('Pomodoro settings overlay the timer without changing its layout', async () => {
	const [pomodoro, styles] = await Promise.all([
		source('../src/features/pomodoro/ui/pomodoro-panel/index.tsx'),
		source('../src/features/pomodoro/ui/pomodoro-panel/style.css.ts'),
	]);
	assert.ok(pomodoro.indexOf('<section class={styles.timer}') < pomodoro.indexOf('<div class={styles.settingsOverlay}'));
	assert.ok(pomodoro.indexOf('<div class={styles.settingsOverlay}') < pomodoro.indexOf('<div class={styles.clock}'));
	assert.match(styles, /timer: style\(\{ position: "relative"/);
	assert.match(styles, /settingsOverlay: style\(\{ position: "absolute"[^}]*zIndex: 2/);
	assert.equal((pomodoro.match(/onChange=\{saveSettings\}/g) ?? []).length, 4);
	const settingsStart = pomodoro.indexOf('<div class={styles.settingsForm}>');
	const settingsForm = pomodoro.slice(settingsStart, pomodoro.indexOf('</div>', settingsStart));
	assert.doesNotMatch(settingsForm, /<Button|type="submit"|props\.t\("save"\)/);
	assert.match(pomodoro, /if \(showSettings\(\) && \(/);
	assert.match(pomodoro, /Icon name=\{props\.pomodoro\.running\(\) \? "pause" : "play"\}/);
	assert.match(pomodoro, /size=\{16\} \/>\s*<\/Button>\s*<Show when=\{props\.pomodoro\.timerReady\(\) && props\.pomodoro\.seconds\(\) !== props\.pomodoro\.phaseSeconds\(\)\}/);
	assert.match(pomodoro, /<Icon name="reset" size=\{14\} \/>/);
	assert.match(styles, /primaryButton: style\(\[button, \{ boxSizing: "border-box", width: 64, minWidth: 64, height: 32, minHeight: 32/);
	assert.match(styles, /resetButton: style\(\[button, \{ position: "absolute", top: "50%", left: "calc\(50% \+ 38px\)"[^}]*width: 36, minWidth: 36, height: 32, minHeight: 32/);
});

test('Archive canvas layout is no longer selectable or rendered', async () => {
	const settings = await source('../src/features/change-preferences/ui/settings-dialog/index.tsx');
	const canvas = await source('../src/pages/canvas/ui/canvas/index.tsx');
	assert.doesNotMatch(settings, /value:\s*"archive"|archiveCanvas/);
	assert.doesNotMatch(canvas, /archive-view|layout\s*===\s*"archive"/);
	assert.match(canvas, /GraphCanvas/);
});
