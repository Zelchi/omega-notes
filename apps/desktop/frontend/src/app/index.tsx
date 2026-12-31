import Button from "@/shared/ui/button";
import { createEffect, createSignal, lazy, on, onCleanup, onMount, Show, Suspense, type Component } from "solid-js";
import { createPresence } from "@/shared/lib/presence";
import { pathForFile } from "@/shared/lib/desktop";
import { isPageHidden, onPageVisibilityChange } from "@/shared/lib/page-visibility";

import { formatAiChatShortcut, formatKeyboardShortcut } from "@/features/change-preferences/model/ai-chat-shortcut";
import WindowTitlebar from "./ui/window-titlebar";
import FloatingSearch from "./ui/floating-search";

import { useAppController } from "./controller";
import { styles } from "./style.css.ts";
import { BackgroundIntensityProvider, BackgroundThemeProvider } from "@/shared/ui/ascii-backdrop";
import { LofiPlayerProvider } from "@/features/lofi-player/model/player";
import ToastStack, { type ToastMessage } from "@/shared/ui/toast";
import { shouldKeepPdfPanelMounted } from "@/features/manage-pdfs/model/panel-presence";

const StudyToolbar = lazy(() => import("@/features/study-notes/ui/study-toolbar"));
const Canvas = lazy(() => import("@/pages/canvas/ui/canvas"));
const Note = lazy(() => import("@/pages/notes/ui/note"));
const SettingsDialog = lazy(() => import("@/features/change-preferences/ui/settings-dialog"));
const VaultDialog = lazy(() => import("@/features/manage-vault/ui/vault-dialog"));
const StudyDialog = lazy(() => import("@/features/study-notes/ui/study-dialog"));
const DeleteConfirmationDialog = lazy(() => import("@/shared/ui/delete-confirmation-dialog"));
const NoteLoadIssuesDialog = lazy(() => import("./ui/note-load-issues-dialog"));
const NoteNameDialog = lazy(() => import("./ui/note-name-dialog"));
const AiChatPanel = lazy(() => import("@/features/chat-with-ai/ui/ai-chat-panel"));
const CheckForUpdatesButton = lazy(() => import("@/features/check-for-updates/ui/check-for-updates-button").then((module) => ({ default: module.CheckForUpdatesButton })));
const KanbanPanel = lazy(() => import("@/features/manage-kanban/ui/kanban-panel"));
const PdfPanel = lazy(() => import("@/features/manage-pdfs/ui/pdf-panel"));
const PomodoroPanel = lazy(() => import("@/features/pomodoro/ui/pomodoro-panel"));
const TransformPanel = lazy(() => import("@/features/transform-notes/ui/transform-panel"));

const mountOnFirstOpen = (isOpen: () => boolean) => {
	const [mounted, setMounted] = createSignal(isOpen());
	createEffect(() => {
		if (isOpen()) setMounted(true);
	});
	return mounted;
};

const AppView: Component = () => {
	const app = useAppController();
	const [toasts, setToasts] = createSignal<ToastMessage[]>([]);
	let nextToastId = 0;
	const dismissToast = (id: number) => setToasts(items => items.filter(item => item.id !== id));
	const clearToastSource = (source: string) => setToasts(items => items.filter(item => item.source !== source));
	const notify = (toast: Omit<ToastMessage, "id">) => setToasts(items => [...items.filter(item => item.source !== toast.source), { ...toast, id: ++nextToastId }]);
	createEffect(on(app.updates.status, status => {
		clearToastSource("updates");
		if (status === "available") notify({
			source: "updates",
			kind: "info",
			message: () => `${app.t("updateAvailable")} ${app.updates.version()}`,
			action: { label: () => app.t("toastViewUpdate"), run: () => { if (!app.settingsOpen()) app.toggleSettings(); } },
		});
		else if (status === "failed") notify({
			source: "updates",
			kind: "error",
			message: () => app.t("updateCheckFailed"),
			action: { label: () => app.t("retry"), run: () => void app.updates.activate() },
		});
	}));
	createEffect(on(app.notes.saveError, failed => {
		clearToastSource("save");
		if (failed) notify({
			source: "save",
			kind: "error",
			message: () => app.t("saveFailed"),
			action: { label: () => app.t("retry"), run: () => void app.notes.flushSave() },
		});
	}));
	onMount(() => {
		const syncPageVisibility = (hidden: boolean) => {
			if (hidden) document.documentElement.dataset.pageHidden = "true";
			else delete document.documentElement.dataset.pageHidden;
		};
		syncPageVisibility(isPageHidden());
		onCleanup(onPageVisibilityChange(syncPageVisibility));
	});
	onMount(() => {
		if (!import.meta.env.DEV) return;
		const preview = new URLSearchParams(window.location.search).get("toast-preview");
		if (preview === "update") notify({
			source: "preview",
			kind: "info",
			message: () => `${app.t("updateAvailable")} 0.0.0`,
			action: { label: () => app.t("toastViewUpdate"), run: () => { if (!app.settingsOpen()) app.toggleSettings(); } },
		});
		else if (preview === "error") notify({
			source: "preview",
			kind: "error",
			message: () => app.t("saveFailed"),
		});
	});
	const handleExportTransform = async (format: "md" | "omega") => {
		const result = await app.exportTransform(format);
		if (!result.ok) {
			if (!result.cancelled) notify({
				source: "transform",
				kind: "error",
				message: () => format === "md" ? app.t("markdownExportFailed") : app.t("omegaExportFailed"),
			});
			return;
		}
		notify({
			source: "transform",
			kind: "info",
			message: () => format === "md" ? app.t("markdownExportDone") : app.t("omegaExportDone"),
		});
	};
	const notifyTransformImport = (result: Awaited<ReturnType<typeof app.importTransform>>) => {
		if (!result.ok) {
			if (!result.cancelled) notify({
				source: "transform",
				kind: "error",
				message: () => result.format === "md"
					? app.t("markdownImportFailed")
					: result.format === "omega" ? app.t("omegaImportFailed") : app.t("transformImportFailed"),
			});
			return;
		}
		notify({
			source: "transform",
			kind: "info",
			message: () => result.format === "md" ? app.t("markdownImportDone") : app.t("omegaImportDone"),
		});
	};
	const handleImportTransform = async () => {
		notifyTransformImport(await app.importTransform());
	};
	const handleDroppedNote = async (file: File) => {
		try {
			const sourcePath = await pathForFile(file);
			if (!sourcePath) throw new Error("TRANSFORM_IMPORT_FAILED");
			notifyTransformImport(await app.importTransformFromPath(sourcePath));
		} catch (error) {
			console.error(error);
			notify({ source: "transform", kind: "error", message: () => app.t("transformImportFailed") });
		}
	};
	const studyToolbarVisible = () => Boolean(app.vaults.activeVaultId()) && !app.notes.loading() && app.navigation.mode() === "view" && !app.navigation.navigating();
	const studyToolbarMounted = mountOnFirstOpen(studyToolbarVisible);
	const settingsMounted = createPresence(app.settingsOpen, 210).present;
	const vaultDialogMounted = createPresence(app.vaults.dialogOpen, 210).present;
	const studyDialogMounted = createPresence(app.studies.open, 210).present;
	const deleteDialogMounted = createPresence(app.noteDeletion.open, 210).present;
	const noteNameDialogMounted = createPresence(app.navigation.nameDialogVisible, 210).present;
	const chatMounted = createPresence(app.chatOpen, 210).present;
	const kanbanMounted = createPresence(app.kanban.open, 210).present;
	const pdfPanelPresence = createPresence(app.pdfs.open, 210).present;
	const pdfsMounted = () => shouldKeepPdfPanelMounted(pdfPanelPresence(), app.pdfs.openedId());
	const pomodoroMounted = createPresence(app.pomodoro.open, 210).present;
	const transformMounted = createPresence(app.transformOpen, 210).present;

	return (
		<BackgroundThemeProvider value={app.preferences.backgroundTheme}>
			<BackgroundIntensityProvider value={app.preferences.backgroundIntensity}>
				<>
				<div class={styles.shell} style={{ "border-radius": app.windowControls.squareCorners() ? "0" : undefined }} inert={app.updates.installing()} onContextMenu={(event) => event.preventDefault()} data-omega-app-shell>
					<WindowTitlebar
						maximized={app.windowControls.maximized()}
						gnome={app.windowControls.gnome()}
						backgroundTheme={app.preferences.backgroundTheme()}
						vaultName={app.vaults.activeVault()?.name}
						vaultDialogOpen={app.vaults.dialogOpen()}
						vaultDialogCanHide={app.vaults.dialogOpen() && Boolean(app.vaults.activeVaultId())}
						t={app.t}
						onVaultClick={app.toggleVaultDialog}
						onSettings={app.toggleSettings}
						settingsOpen={app.settingsOpen()}
						onAiChat={() => app.setChatOpen((open) => !open)}
						aiChatOpen={app.chatOpen()}
						aiChatShortcut={formatAiChatShortcut(app.preferences.aiChatShortcut(), true)}
						aiFeaturesEnabled={app.chatAvailable()}
						kanbanOpen={app.kanban.open()}
						kanbanEnabled={app.preferences.kanbanEnabled()}
						pdfEnabled={app.preferences.pdfEnabled()}
						kanbanShortcut={formatKeyboardShortcut(app.preferences.kanbanShortcut(), true)}
						onKanban={app.toggleKanban}
						onPdfs={app.togglePdfLibrary}
						pomodoroOpen={app.pomodoro.open()}
						pomodoroEnabled={app.preferences.pomodoroEnabled()}
						onPomodoro={app.togglePomodoro}
						transformOpen={app.transformOpen()}
						onTransform={app.toggleTransform}
						onMinimize={app.windowControls.minimize}
						onToggleMaximize={() => void app.windowControls.toggleMaximize()}
						onClose={app.windowControls.close}
					/>
					<main class={styles.main} data-omega-main inert={app.noteDeletion.open() || app.studies.open()}>
						<FloatingSearch
							notes={app.notes.sortedNotes()}
							mode={app.temporaryReading.mode()}
							showBackButton={true}
							backButtonDisabled={app.navigation.navigating() || app.notes.loading() || app.navigation.route() === "canvas" && !app.navigation.hasLastNote()}
							canGoBack={app.navigation.canGoBack()}
							canGoForward={app.navigation.canGoForward()}
							onHistoryBack={() => void app.navigation.goBack()}
							onHistoryForward={() => void app.navigation.goForward()}
							isOnCanvas={app.navigation.route() === "canvas"}
							isCanvasNote={app.navigation.route() === "note" && app.navigation.selectedNote()?.document.format === "omega-canvas"}
							searchShortcut={app.preferences.searchShortcut()}
							t={app.t}
							onBack={() => {
								if (app.navigation.route() === "note") app.navigation.backToCanvas();
								else void app.navigation.backToLastNote();
							}}
							onModeChange={app.navigation.setMode}
							onSelectNote={app.navigation.selectSearchResult}
						/>
						<div class={styles.pageViewport} style={{ "pointer-events": app.navigation.navigating() ? "none" : undefined }} aria-busy={app.navigation.navigating()}>
							<div class={styles.pageSurface}>
								<Suspense fallback={null}>
									<Show
										when={app.navigation.route() === "canvas"}
										fallback={
											<Note
												vaultId={app.vaults.activeVaultId() ?? ""}
								note={app.navigation.selectedNote()}
												notes={app.notes.notes()}
												referenceTitles={app.notes.referenceTitles()}
												mode={app.temporaryReading.mode()}
												t={app.t}
													onDelete={() => { const note = app.navigation.selectedNote(); const summary = note && app.notes.notes().find(item => item.id === note.id); if (summary) void app.requestDeleteNote(summary); }}
												deleteDisabled={app.noteDeletion.pending() || app.canvasHistory.pending() || app.notes.loading()}
														onTitleChange={app.navigation.updateTitle}
														onDocumentChange={app.navigation.updateDocument}
														onDeleteMedia={app.deleteMediaFromAllVaults}
												onOpenMissingNote={(target) => void app.noteReferences.open(target)}
												onOpenNote={app.navigation.openNote}
												onRegisterBeforeShutdown={app.registerBeforeShutdown}
											/>
										}
									>
										<Canvas
											vaultId={app.vaults.activeVaultId() ?? ""}
											layout={app.preferences.canvasLayout()}
											ready={app.notes.hasLoadedVault()}
											loading={app.notes.loading()}
											onReload={app.notes.reload}
											notes={app.notes.sortedNotes()}
							onCreateNote={app.createNoteAtCanvas}
												onOpenNote={app.navigation.openNote}
												onPreloadNote={(noteId) => { void app.notes.loadNote(noteId).catch(() => undefined); }}
												onRequestRename={app.requestRenameNote}
							onDeleteNote={app.requestDeleteNote}
											busy={app.canvasHistory.pending() || app.vaultActionPending() || app.navigation.navigating()}
											suspended={app.navigation.navigating()}
											noteLockShortcut={app.preferences.noteLockShortcut()}
											noteLockShortcutEnabled={!!app.vaults.activeVaultId() && !app.settingsOpen() && !app.chatOpen() && !app.kanban.open() && !app.pdfs.open() && !app.pomodoro.open() && !app.transformOpen() && !app.vaults.dialogOpen() && !app.studies.open() && !app.noteDeletion.open() && !app.noteDeletion.pending() && !app.navigation.nameDialogVisible() && !app.updates.installing()}
											restoration={app.canvasHistory.restoration()?.vaultId === app.vaults.activeVaultId() ? app.canvasHistory.restoration() : undefined}
											onRegisterHistory={app.canvasHistory.register}
											onHistoryRestored={app.canvasHistory.restored}
											onNoteCreated={app.canvasHistory.created}
											onNotesMoved={app.canvasHistory.moved}
											mode={app.navigation.mode()}
											t={app.t}
											centerOnMount={app.navigation.canvasCenterOnMount()}
							onCanvasMount={() => app.navigation.setCenteredAtLaunch(true)}
							hideCanvasControls={app.preferences.hideCanvasControls()}
						/>
									</Show>
								</Suspense>
							</div>
						</div>
						<Show when={app.noteReferences.error()}>
							<div class={styles.saveNotice} role="alert">{app.t("createLinkedNoteFailed")}</div>
						</Show>
						<Show when={app.noteDeletion.error() && !app.noteDeletion.target()}>
							<div class={styles.saveNotice} role="alert">{app.t("deleteNoteFailed")}</div>
						</Show>
						<Show when={app.canvasHistory.error() && !app.noteDeletion.error()}>
							<div class={styles.saveNotice} role="alert">{app.t("canvasHistoryFailed")}</div>
						</Show>
						<Show when={app.notes.conflicts()[0]} keyed>{id => <div class={styles.saveNotice} style={{ "flex-wrap": "wrap" }} role="alert">
							<span>{app.t("noteExternalConflict").replace("{title}", app.notes.notes().find(note => note.id === id)?.displayTitle ?? app.notes.notes().find(note => note.id === id)?.title ?? "")}</span>
							<Button class={styles.retryButton} disabled={app.notes.resolvingConflict()} onClick={() => void app.notes.resolveConflict(id, true, app.t("noteLocalCopySuffix"))}>{app.t("noteKeepLocalCopy")}</Button>
							<Button class={styles.retryButton} disabled={app.notes.resolvingConflict()} onClick={() => void app.notes.resolveConflict(id, false, app.t("noteLocalCopySuffix"))}>{app.t("noteLoadExternal")}</Button>
						</div>}</Show>

						<Show when={app.notes.saveError() && !app.notes.conflicts().length}>
							<div class={styles.saveNotice} role="alert">
								<span>{app.t("saveFailed")}</span>
								<Button class={styles.retryButton} type="button" onClick={() => void app.notes.flushSave()}>
									{app.t("retry")}
								</Button>
							</div>
						</Show>
						<Show when={studyToolbarMounted()}>
							<Suspense fallback={null}>
								<StudyToolbar study={app.studies} t={app.t} aiEnabled={app.chatAvailable()} visible={studyToolbarVisible()} />
							</Suspense>
						</Show>
					</main>
					<Show when={studyDialogMounted()}>
						<Suspense fallback={null}>
							<StudyDialog study={app.studies} t={app.t} notes={app.notes.notes()} referenceTitles={app.notes.referenceTitles()}
								canGenerate={app.canGenerateStudy()} connected={app.studyConnected()}
								aiBusy={app.studyAiBusy()}
								chatBusy={app.aiChat.sending() || app.aiChat.chat().busy}
								onConnect={() => app.aiChat.setOpen(true)} onOpenNote={app.openStudyNote} />
						</Suspense>
					</Show>

					<Show when={deleteDialogMounted()}>
						<Suspense fallback={null}>
							<DeleteConfirmationDialog open={app.noteDeletion.open()} name={app.noteDeletion.target()?.displayTitle ?? app.noteDeletion.target()?.title}
								title={app.t("deleteNote")} message={app.t("deleteNoteConfirmation")} errorMessage={app.t("deleteNoteFailed")}
								pending={app.noteDeletion.pending()} error={app.noteDeletion.error()}
								t={app.t} onClose={app.noteDeletion.close} onCancel={app.noteDeletion.cancel} onConfirm={app.noteDeletion.confirm} />
						</Suspense>
					</Show>
					<Show when={settingsMounted()}>
						<Suspense fallback={null}>
							<SettingsDialog
								category={app.settingsCategory} onCategoryChange={app.setSettingsCategory}
								soundVolume={app.preferences.soundVolume()}
								onSoundVolumeChange={app.preferences.setSoundVolume}
								muteLofiDuringBreaks={app.pomodoro.muteLofiDuringBreaks()}
								onMuteLofiDuringBreaksChange={app.pomodoro.setMuteLofiDuringBreaks}
								backgroundIntensity={app.preferences.backgroundIntensity()}
								onBackgroundIntensityChange={app.preferences.setBackgroundIntensity}
								aiResetting={app.aiChat.resetting()}
								aiCleanupError={app.aiChat.cleanupError()}
								canvasLayout={app.preferences.canvasLayout()}
								onCanvasLayoutChange={app.preferences.setCanvasLayout}
								aiFeaturesEnabled={app.preferences.aiFeaturesEnabled()}
								pomodoroEnabled={app.preferences.pomodoroEnabled()}
								onPomodoroEnabledChange={app.preferences.setPomodoroEnabled}
								kanbanEnabled={app.preferences.kanbanEnabled()}
								onKanbanEnabledChange={app.preferences.setKanbanEnabled}
								pdfEnabled={app.preferences.pdfEnabled()}
								onPdfEnabledChange={app.preferences.setPdfEnabled}
								aiChatShortcut={app.preferences.aiChatShortcut()}
								onAiChatShortcutChange={app.preferences.setAiChatShortcut}
								pomodoroShortcut={app.preferences.pomodoroShortcut()}
								onPomodoroShortcutChange={app.preferences.setPomodoroShortcut}
								kanbanShortcut={app.preferences.kanbanShortcut()}
								onKanbanShortcutChange={app.preferences.setKanbanShortcut}
								searchShortcut={app.preferences.searchShortcut()}
								onSearchShortcutChange={app.preferences.setSearchShortcut}
										canvasLayoutShortcut={app.preferences.canvasLayoutShortcut()}
								onCanvasLayoutShortcutChange={app.preferences.setCanvasLayoutShortcut}
								noteLockShortcut={app.preferences.noteLockShortcut()}
								onNoteLockShortcutChange={app.preferences.setNoteLockShortcut}
								onAiFeaturesEnabledChange={app.preferences.setAiFeaturesEnabled}
								versionControl={() => <CheckForUpdatesButton t={app.t} updates={app.updates} />}
								open={app.settingsOpen()}
								centerCanvasOnLaunch={app.preferences.centerCanvasOnLaunch()}
								hideCanvasControls={app.preferences.hideCanvasControls()}
								language={app.preferences.language()}
								theme={app.preferences.theme()}
								backgroundTheme={app.preferences.backgroundTheme()}
								textCursor={app.preferences.textCursor()}
								t={app.t}
								onClose={() => app.setSettingsOpen(false)}
								onCenterCanvasChange={app.preferences.setCenterCanvasOnLaunch}
								onHideCanvasControlsChange={app.preferences.setHideCanvasControls}
								onLanguageChange={app.preferences.setLanguage}
								onThemeChange={app.preferences.setTheme}
								onBackgroundThemeChange={app.preferences.setBackgroundTheme}
								onTextCursorChange={app.preferences.setTextCursor}
							/>
						</Suspense>
					</Show>
					<Show when={noteNameDialogMounted()}>
						<Suspense fallback={null}>
							<NoteNameDialog
								open={app.navigation.nameDialogVisible()}
								mode={app.navigation.nameDialog()}
								kind={app.navigation.nameDialogKind()}
								title={app.navigation.nameDialogTitle()}
								error={app.navigation.nameDialogError()}
								saving={app.navigation.savingName()}
								t={app.t}
								onKindChange={app.navigation.setNameDialogKind}
								onTitleChange={app.navigation.setNameDialogTitle}
								onClose={app.navigation.hideNameDialog}
								onCancel={app.navigation.cancelNameDialog}
								onSubmit={app.navigation.confirmNameDialog}
							/>
						</Suspense>
					</Show>
					<Show when={vaultDialogMounted()}>
						<Suspense fallback={null}>
							<VaultDialog
								open={app.vaults.dialogOpen()}
								dialogState={app.vaults.dialogState}
								required={!app.vaults.activeVaultId()}
								vaults={app.vaults.vaults()}
								activeVaultId={app.vaults.activeVaultId()}
								getDetails={app.vaults.getDetails}
								error={app.vaults.error()}
								errorAction={app.vaults.errorAction()}
								saving={app.vaults.saving() || app.vaultActionPending() || app.canvasHistory.mutating() || app.noteReferences.pending()}
								t={app.t}
								onClose={app.vaults.closeDialog}
								onClearError={app.vaults.clearError}
								onRetryLoad={() => void app.vaults.retryLoad()}
								onCreate={app.createVault}
								onRename={app.renameVault}
								onDelete={app.deleteVault}
								onSelect={(vault) => void app.selectVault(vault)}
								onReorder={app.vaults.reorder}
							/>
						</Suspense>
					</Show>
					<Show when={app.notes.loadIssues().length > 0}>
						<Suspense fallback={null}>
							<NoteLoadIssuesDialog issues={app.notes.loadIssues()} t={app.t} onClose={app.notes.dismissLoadIssues} />
						</Suspense>
					</Show>
					<Show when={chatMounted()}>
						<Suspense fallback={null}>
							<Show when={app.aiChatLoaded()}>
								<AiChatPanel aiChat={app.aiChat} notes={app.notes.notes()} onOpenNote={(note) => void app.openAiNote(note)} t={app.t} />
							</Show>
						</Suspense>
					</Show>
					<Show when={kanbanMounted()}>
						<Suspense fallback={null}>
						<KanbanPanel kanban={app.kanban} notes={app.notes} t={app.t}
							onOpenNote={note => void app.openAiNote(note)} onCreateNote={app.createKanbanNote} />
						</Suspense>
					</Show>
					<Show when={pdfsMounted()}>
						<Suspense fallback={null}>
							<PdfPanel library={app.pdfs} notes={app.notes.sortedNotes()} referenceTitles={app.notes.referenceTitles()} t={app.t}
								onClose={() => app.pdfs.setOpen(false)} onOpenNote={app.navigation.openNote} />
						</Suspense>
					</Show>
					<Show when={pomodoroMounted()}>
						<Suspense fallback={null}>
						<PomodoroPanel pomodoro={app.pomodoro} t={app.t} onHideWindow={app.windowControls.close} />
						</Suspense>
					</Show>
					<Show when={transformMounted()}>
						<Suspense fallback={null}>
							<TransformPanel open={app.transformOpen()} busy={app.transformBusy()} vaultAvailable={Boolean(app.vaults.activeVaultId())}
								noteKind={app.transformNoteKind()} t={app.t}
								onClose={() => app.setTransformOpen(false)}
								onExport={(format) => { void handleExportTransform(format); }}
								onImport={() => { void handleImportTransform(); }}
								onImportFile={(file) => { void handleDroppedNote(file); }} />
						</Suspense>
					</Show>

					<ToastStack messages={toasts()} dismiss={dismissToast} />
				</div>
				<Show when={app.updates.installing()}>
					<div class={styles.updateOverlay} style={{ "border-radius": app.windowControls.squareCorners() ? "0" : undefined }} role="alert" aria-live="assertive">{app.t("installingUpdate")}</div>
				</Show>
				</>
			</BackgroundIntensityProvider>
		</BackgroundThemeProvider>
	);
};

const App: Component = () => <LofiPlayerProvider><AppView /></LofiPlayerProvider>;

export default App;
