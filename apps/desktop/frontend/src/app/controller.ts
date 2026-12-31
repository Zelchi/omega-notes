import { open, saveFile, withCancellableReadsPaused } from "@/shared/lib/desktop";
import { useCreateNoteFromLink } from "@/features/create-note-from-link";
import {
	exportNoteMarkdown as exportNoteMarkdownCommand,
	exportNoteOmega as exportNoteOmegaCommand,
	importMarkdownNote as importMarkdownNoteCommand,
	importOmegaNote as importOmegaNoteCommand,
	isMarkdownNotePath,
	isOmegaNotePath,
	suggestMarkdownFileName,
	suggestOmegaFileName,
	type NoteFileExtension,
} from "@/features/transform-notes";
import type { StudiesController } from "@/features/study-notes/model/controller";
import type { StudyKind } from "@/entities/study";
import { useNoteDeletion } from "@/features/delete-note/model/controller";
import { useCanvasHistory } from "@/features/undo-canvas-edit";
import { deleteNoteMediaEverywhere, normalizeNoteTitle, NOTE_TITLE_MAX_LENGTH, useNotes, type NoteMediaType, type NoteSummary } from "@/entities/note";
import { createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { translate, type TranslationKey } from "@/shared/lib/i18n";
import { configureTrayMenu, onTrayAction } from "./api/tray.repository";
import { showMainWindowIfHidden } from "./api/window.repository";
import { useVaults } from "@/features/manage-vault/model/vaults.controller";
import type { Vault } from "@/entities/vault";
import { matchesAiChatShortcut, matchesKeyboardShortcut } from "@/features/change-preferences/model/ai-chat-shortcut";
import { matchesCanvasLayoutShortcut } from "@/features/change-preferences/model/canvas-layout-shortcut";
import { usePreferences } from "@/features/change-preferences/model/preferences.controller";
import { useWindowControls } from "./model/window-controls.controller";
import { useNoteNavigationController } from "./model/note-navigation.controller";
import { shouldHideWindow, type AppWindow } from "./model/window-visibility";
import { useUpdatesController } from "@/features/check-for-updates/model/updates.controller";
import type { AiChatController } from "@/features/chat-with-ai/model/ai-chat.controller";
import { useTemporaryNoteReading } from "@/features/temporary-note-reading";
import { disposeSounds, prepareSounds } from "@/shared/ui/sound";
import { useKanban } from "@/features/manage-kanban/model/controller";
import { usePdfLibrary } from "@/features/manage-pdfs/model/controller";
import { usePomodoro } from "@/features/pomodoro/model/controller";
import { useLofiPlayer } from "@/features/lofi-player/model/player";
import type { SettingsCategory } from "@/features/change-preferences/model/preferences";
import { createLazyController } from "./model/lazy-controller";
import { createSaveCheckpoints } from "./model/save-checkpoints";

type TransformTransferOutcome =
	| { ok: true; format: NoteFileExtension }
	| { ok: false; cancelled?: boolean; error?: string; format?: NoteFileExtension };

export const useAppController = () => {
	const lofiPlayer = useLofiPlayer();
	const vaults = useVaults();
	const preferences = usePreferences();
	const kanban = useKanban(vaults.activeVaultId);
	const pdfs = usePdfLibrary(vaults.activeVaultId, (key) => translate(preferences.language(), key));
	const pomodoro = usePomodoro(vaults.activeVaultId, () => {
		if (!preferences.pomodoroEnabled()) return;
		hideOtherWindows("pomodoro");
		pomodoro.setOpen(true);
		void showMainWindowIfHidden().catch(console.error);
	});
	createEffect(() => {
		if (!preferences.kanbanEnabled()) kanban.setOpen(false);
	});
	createEffect(() => {
		if (!preferences.pdfEnabled()) {
			pdfs.setOpen(false);
			pdfs.openDocument(undefined);
		}
	});
	createEffect(() => {
		if (!preferences.pomodoroEnabled()) {
			pomodoro.setOpen(false);
			if (pomodoro.running()) pomodoro.pause();
		}
	});
	createEffect(() => lofiPlayer.setPomodoroMuted(pomodoro.muteLofi()));
	const notes = useNotes(vaults.activeVaultId);
	const t = (key: TranslationKey) => translate(preferences.language(), key);
	let saveNoteTitle: (() => Promise<boolean>) | undefined;
	let saveAiChats: (() => Promise<boolean>) | undefined;
	let saveStudies: (() => Promise<boolean>) | undefined;
	const [vaultActionPending, setVaultActionPending] = createSignal(false);
	const [transformBusy, setTransformBusy] = createSignal(false);
	const [transformOpen, setTransformOpen] = createSignal(false);
	createEffect(() => {
		vaults.activeVaultId();
		setTransformOpen(false);
	});
	const { beforeAiRequest, beforeShutdown } = createSaveCheckpoints({
		resolvingConflict: () => notes.resolvingConflict(),
		saveNoteTitle: () => saveNoteTitle?.() ?? Promise.resolve(true),
		saveNotes: () => notes.flushSave(),
		saveAiChats: () => saveAiChats?.() ?? Promise.resolve(true),
		saveKanban: () => kanban.flushSave(),
		savePdfs: () => pdfs.flushSave(),
		savePomodoro: () => pomodoro.flushSave(),
		saveStudies: () => saveStudies?.() ?? Promise.resolve(true),
	});
	const windowControls = useWindowControls(beforeShutdown, t);
	createEffect(() => {
		void configureTrayMenu({
			show: t("trayShow"),
			hide: t("trayHide"),
			start: t("trayPomodoroStart"),
			pause: t("trayPomodoroPause"),
			reset: t("trayPomodoroReset"),
			musicPlay: t("musicPlayerPlay"),
			musicPause: t("musicPlayerPause"),
			musicNext: t("musicPlayerNext"),
			update: t("updateAction"),
			exit: t("trayExit"),
		}, pomodoro.running(), lofiPlayer.isActive(), preferences.pomodoroEnabled()).catch(console.error);
	});
	const navigation = useNoteNavigationController({
		notes,
		activeVaultId: vaults.activeVaultId,
		centerCanvasOnLaunch: preferences.centerCanvasOnLaunch,
		beforeNavigate: async () => saveNoteTitle ? saveNoteTitle() : true,
		t,
	});
	const aiChatLazy = createLazyController<AiChatController>(() =>
		Promise.all([
			import("@/features/chat-with-ai/model/ai-chat.controller"),
			import("@/features/chat-with-ai/api/providers"),
		]).then(([controller, providers]) => () => controller.useAiChat({
			provider: providers.defaultAiProvider, enabled: preferences.aiFeaturesEnabled, vaultId: vaults.activeVaultId,
			notes: notes.notes, currentNote: () => navigation.route() === "note" ? navigation.selectedNote() : undefined,
			notesReady: () => !notes.loading() && notes.hasLoadedVault(), beforeSend: beforeAiRequest,
			applyLinkedMentions: notes.applyLinkedMentions, t,
		})),
	);
	createEffect(() => {
		if (preferences.aiFeaturesEnabled()) void aiChatLazy.load().catch(error => console.warn("Could not load AI chat", error));
	});
	const aiChatFallbacks = {
		canUndoLinks: () => false,
		providers: [],
		installedProviders: () => ({ codex: false, claude: false, opencode: false, antigravity: false }),
		checkingProviders: () => false,
		open: () => false,
		status: () => ({ connected: false, authenticated: false }),
		sending: () => false,
		resetting: () => false,
		cleanupError: () => undefined,
		models: () => [],
		selectedModel: () => undefined,
		selectedEffort: () => "",
		fastAvailable: () => false,
		pending: () => false,
		ready: () => false,
		error: () => undefined,
		chat: () => ({ messages: [], referenceTitles: {}, draft: "", model: "", effort: "", fast: false, busy: false }),
	} satisfies Partial<AiChatController>;
	const aiChat = new Proxy({} as AiChatController, {
		get: (_target, property) => {
			const current = aiChatLazy.controller();
			if (current) {
				const value = Reflect.get(current, property, current);
				return typeof value === "function" ? value.bind(current) : value;
			}
			if (property === "provider") return undefined;
			if (property === "setOpen") return (value: boolean | ((open: boolean) => boolean)) => {
				const open = typeof value === "function" ? value(false) : value;
				if (!open) return;
				if (!preferences.aiFeaturesEnabled()) return;
				void aiChatLazy.load().then(controller => controller?.setOpen(true))
					.catch(error => console.warn("Could not open AI chat", error));
			};
			if (property === "flushSave") return () => Promise.resolve(true);
			if (property === "describeError") return (_failure: unknown) => t("aiRequestFailed");
			if (typeof property === "string" && property in aiChatFallbacks) {
				return aiChatFallbacks[property as keyof typeof aiChatFallbacks];
			}
			return (...args: unknown[]) => {
				const request = aiChatLazy.load().then(controller => {
					if (!controller) return undefined;
					const action = Reflect.get(controller, property, controller);
					return typeof action === "function" ? action.apply(controller, args) : undefined;
				});
				if (property === "requestText") return request.then(value => value ?? Promise.reject(Error("AI_DISCONNECTED")));
				return request.catch(error => console.warn("Could not run AI chat action", error));
			};
		},
	});
	const chatAvailable = () => preferences.aiFeaturesEnabled();
	const chatOpen = () => aiChat.open();
	const setChatOpen = (value: boolean | ((open: boolean) => boolean)) => {
		const open = typeof value === "function" ? value(chatOpen()) : value;
		if (open) hideOtherWindows("chat");
		aiChat.setOpen(open);
	};
	const toggleKanban = () => {
		if (!preferences.kanbanEnabled() || !vaults.activeVaultId()) return;
		if (!kanban.open()) hideOtherWindows("kanban");
		kanban.setOpen((open) => !open);
	};
	const togglePdfLibrary = () => {
		if (!preferences.pdfEnabled() || !vaults.activeVaultId()) return;
		if (!pdfs.open()) hideOtherWindows("pdfs");
		pdfs.setOpen((open) => !open);
	};
	const togglePomodoro = () => {
		if (!preferences.pomodoroEnabled() || !vaults.activeVaultId()) return;
		if (!pomodoro.open()) hideOtherWindows("pomodoro");
		pomodoro.setOpen((open) => !open);
	};
	const toggleTransform = () => {
		if (!vaults.activeVaultId()) return;
		if (!transformOpen()) hideOtherWindows("transform");
		setTransformOpen((open) => !open);
	};
	const studyConnected = () => aiChat.status().connected && aiChat.status().authenticated;
	const studyAiBusy = () => aiChat.pending() || aiChat.sending() || aiChat.chat().busy;
	const canGenerateStudy = () => chatAvailable() && !notes.loading() && !vaultActionPending() && !studyAiBusy() &&
		aiChat.ready() && studyConnected();
	const studiesLazy = createLazyController<StudiesController>(() =>
		import("@/features/study-notes/model/controller").then(({ useStudies }) => () => useStudies({
			vaultId: vaults.activeVaultId, noteSummaries: notes.notes,
			currentNote: () => navigation.route() === "note" ? navigation.selectedNote() : undefined,
			aiEnabled: chatAvailable, canGenerate: canGenerateStudy,
			aiConnected: studyConnected,
			requestText: (...args) => aiChat.requestText(...args),
			describeAiError: failure => aiChat.describeError(failure),
			onOpenNote: navigation.openNote, t,
		})),
	);
	const studies = new Proxy({} as StudiesController, {
		get: (_target, property) => {
			if (property === "close") return () => studiesLazy.controller()?.close();
			if (property === "open") return () => studiesLazy.controller()?.open() ?? false;
			if (property === "show") return (kind: StudyKind) => {
				if (!chatAvailable()) return;
				void studiesLazy.load().then(controller => {
					if (controller && vaults.activeVaultId()) {
						hideOtherWindows("study");
						controller.show(kind);
					}
				}).catch(error => console.warn("Could not open study tools", error));
			};
			const current = studiesLazy.controller();
			if (current) {
				const value = Reflect.get(current, property, current);
				return typeof value === "function" ? value.bind(current) : value;
			}
			if (property === "activeRequestKind") return () => undefined;
			if (property === "kind") return () => "flashcards";
			if (property === "flushSave") return () => Promise.resolve(true);
			if (property === "canRandom") return () => notes.notes().some(note => note.id !== navigation.selectedNote()?.id);
			if (property === "randomNote") return () => {
				const loaded = studiesLazy.controller();
				if (loaded) return loaded.randomNote();
				const selectedId = navigation.selectedNote()?.id;
				const candidates = notes.notes().filter(note => note.id !== selectedId);
				if (!candidates.length) return;
				void navigation.openNote(candidates[Math.floor(Math.random() * candidates.length)]);
			};
			return undefined;
		},
	});
	saveAiChats = () => aiChat.flushSave();
	saveStudies = () => studies.flushSave();
	const [settingsOpen, setSettingsOpen] = createSignal(false);
	const [settingsCategory, setSettingsCategory] = createSignal<SettingsCategory>("preferences");
	const toggleSettings = () => {
		if (settingsOpen()) {
			setSettingsOpen(false);
			return;
		}
		hideOtherWindows("settings");
		setSettingsOpen(true);
	};
	const canvasHistory = useCanvasHistory({
		vaultId: vaults.activeVaultId,
		notes,
		setLayout: preferences.setCanvasLayout,
		enabled: () => navigation.route() === "canvas" && navigation.mode() === "edit" &&
			!notes.loading() && !navigation.nameDialogVisible() && !vaults.dialogOpen() && !settingsOpen() &&
			!chatOpen() && !kanban.open() && !pdfs.open() && !pomodoro.open() && !transformOpen() && !studies.open() &&
			!noteDeletion.open() && !noteDeletion.pending() && !vaultActionPending() && !updates.installing() && !notes.loadIssues().length,
	});
	const noteDeletion = useNoteDeletion({
		vaultId: vaults.activeVaultId,
		notes: notes.notes,
		blocked: () => notes.loading() || canvasHistory.pending() || vaultActionPending() || navigation.navigating() || updates.installing(),
		beforeDelete: async () => {
			if (saveNoteTitle && !(await saveNoteTitle())) return false;
			return notes.flushSave();
		},
		remove: canvasHistory.remove,
		onDeleted: () => {
			if (navigation.route() === "note" && !navigation.selectedNote()) void navigation.backToCanvas();
		},
	});
	const deleteMediaFromAllVaults = async (mediaType: NoteMediaType, mediaId: string): Promise<void> => {
		const vaultId = vaults.activeVaultId();
		if (!vaultId || notes.loading() || notes.resolvingConflict() || canvasHistory.pending() ||
			vaultActionPending() || noteDeletion.pending() || navigation.navigating()) {
			throw new Error("MEDIA_DELETE_BLOCKED");
		}
		if (saveNoteTitle && !(await saveNoteTitle())) throw new Error("NOTE_SAVE_FAILED");
		if (!(await notes.flushSave()) || vaultId !== vaults.activeVaultId()) throw new Error("NOTE_SAVE_FAILED");
		await deleteNoteMediaEverywhere(mediaId, mediaType);
		notes.removeMediaReferences(mediaType, mediaId);
	};
	const noteReferences = useCreateNoteFromLink({
		notes, vaultId: vaults.activeVaultId, sourceNoteId: () => navigation.selectedNote()?.id,
		enabled: () => !notes.loading() && !vaultActionPending() && !canvasHistory.pending() &&
			!navigation.nameDialogVisible() && !vaults.dialogOpen() && !noteDeletion.open() && !noteDeletion.pending() && !updates.installing(),
		beforeOpen: beforeShutdown, onOpenNote: navigation.openNote,
	});
	const updates = useUpdatesController(beforeShutdown, () =>
		!studies.open() && !noteDeletion.target() && !noteDeletion.pending() && !navigation.nameDialog() && !navigation.navigating() && !vaults.dialogOpen() && !vaults.saving() && !vaultActionPending() && !canvasHistory.pending() && !noteReferences.pending(),
	);
	const temporaryReading = useTemporaryNoteReading({
		mode: navigation.mode,
		noteId: () => navigation.selectedNote()?.id,
		enabled: () => navigation.route() === "note" && Boolean(navigation.selectedNote()) &&
			!navigation.nameDialogVisible() && !vaults.dialogOpen() && !settingsOpen() && !studies.open() && !updates.installing(),
	});
	const hideOtherWindows = (keep: AppWindow) => {
		if (shouldHideWindow(keep, "chat")) setChatOpen(false);
		if (shouldHideWindow(keep, "kanban")) kanban.setOpen(false);
		if (shouldHideWindow(keep, "pdfs")) pdfs.setOpen(false);
		if (shouldHideWindow(keep, "pomodoro")) pomodoro.setOpen(false);
		if (shouldHideWindow(keep, "transform")) setTransformOpen(false);
		if (shouldHideWindow(keep, "settings")) setSettingsOpen(false);
		if (shouldHideWindow(keep, "vault")) vaults.hideDialog();
		if (shouldHideWindow(keep, "study")) studies.close();
		if (shouldHideWindow(keep, "note-name")) navigation.hideNameDialog();
		if (shouldHideWindow(keep, "delete")) noteDeletion.close();
	};
	const toggleVaultDialog = () => {
		if (vaults.dialogOpen()) { vaults.closeDialog(); return; }
		hideOtherWindows("vault");
		vaults.openDialog();
	};
	const createNoteAtCanvas = () => {
		hideOtherWindows("note-name");
		return navigation.createNoteAtCanvas();
	};
	const requestRenameNote = (note: NoteSummary) => {
		hideOtherWindows("note-name");
		void navigation.requestRenameNote(note);
	};
	const requestDeleteNote = (note: NoteSummary) => {
		hideOtherWindows("delete");
		return noteDeletion.request(note);
	};


	const [studyReturn, setStudyReturn] = createSignal<{ vaultId: string; kind: StudyKind }>();
	let studyNavigationDisposed = false, studyNavigationRevision = 0;
	createEffect(() => {
		vaults.activeVaultId(); chatAvailable();
		++studyNavigationRevision; setStudyReturn(undefined);
	});
	onCleanup(() => { studyNavigationDisposed = true; });
	const openStudyNote = async (note: NoteSummary): Promise<void> => {
		const vaultId = vaults.activeVaultId(), kind = studies.kind(), revision = studyNavigationRevision;
		if (!vaultId || !chatAvailable()) return;
		setStudyReturn(undefined); studies.close();
		try { await navigation.openNote(note); }
		catch { /* Se a navegação falhar, retorna ao estudo preservado abaixo. */ }
		if (studyNavigationDisposed || revision !== studyNavigationRevision || vaultId !== vaults.activeVaultId() ||
			!chatAvailable() || studies.open()) return;
		if (navigation.route() === "note" && navigation.selectedNote()?.id === note.id) setStudyReturn({ vaultId, kind });
		else studies.show(kind);
	};
	createEffect(() => {
		const target = studyReturn(), vaultId = vaults.activeVaultId(), enabled = chatAvailable();
		if (!target) return;
		if (!enabled || vaultId !== target.vaultId || studies.open()) { setStudyReturn(undefined); return; }
		if (navigation.route() !== "canvas" || navigation.navigating() || vaults.dialogOpen() || settingsOpen() ||
			navigation.nameDialogVisible() || noteDeletion.open() || noteDeletion.pending() || updates.installing()) return;
		const frame = requestAnimationFrame(() => {
			if (studyNavigationDisposed || studyReturn() !== target || vaults.activeVaultId() !== target.vaultId ||
				!chatAvailable() || navigation.route() !== "canvas") return;
			setStudyReturn(undefined); studies.show(target.kind);
		});
		onCleanup(() => cancelAnimationFrame(frame));
	});

	const toggleTrayMusic = () => {
		if (lofiPlayer.isActive()) { lofiPlayer.toggleMute(); return; }
		if (lofiPlayer.muted()) lofiPlayer.toggleMute();
		lofiPlayer.togglePlayback();
	};

	onMount(() => {
		prepareSounds();
		onCleanup(disposeSounds);
		let active = true;
		let unlistenTray: (() => void) | undefined;
		void onTrayAction(action => {
			switch (action) {
				case "pomodoro-toggle": if (preferences.pomodoroEnabled()) pomodoro.running() ? pomodoro.pause() : pomodoro.start(); break;
				case "pomodoro-reset": if (preferences.pomodoroEnabled()) pomodoro.reset(); break;
				case "music-play-pause": toggleTrayMusic(); break;
				case "music-next": lofiPlayer.nextSource(); break;
				case "update": void updates.requestUpdate(); break;
				case "exit": void windowControls.exit(); break;
			}
		}).then(unlisten => { if (active) unlistenTray = unlisten; else unlisten(); }).catch(console.error);
		onCleanup(() => { active = false; unlistenTray?.(); });
		const preventNativeTab = (event: KeyboardEvent) => {
			if (event.key === "Tab") event.preventDefault();
		};
		addEventListener("keydown", preventNativeTab, true);
		onCleanup(() => removeEventListener("keydown", preventNativeTab, true));

		const onPanelShortcut = (event: KeyboardEvent) => {
			if (event.defaultPrevented || event.isComposing || !vaults.activeVaultId()
				|| navigation.nameDialogVisible() || vaults.dialogOpen() || settingsOpen() || studies.open()
				|| noteDeletion.open() || noteDeletion.pending() || updates.installing()) return;
			const pomodoroMatch = preferences.pomodoroEnabled() && matchesKeyboardShortcut(event, preferences.pomodoroShortcut());
			const kanbanMatch = preferences.kanbanEnabled() && matchesKeyboardShortcut(event, preferences.kanbanShortcut());
			if (!pomodoroMatch && !kanbanMatch) return;
			event.preventDefault();
			event.stopPropagation();
			if (!event.repeat) {
				if (pomodoroMatch) togglePomodoro();
				else toggleKanban();
			}
		};
		addEventListener("keydown", onPanelShortcut, true);
		onCleanup(() => removeEventListener("keydown", onPanelShortcut, true));

		const onAiShortcut = (event: KeyboardEvent) => {
			if (event.defaultPrevented || event.isComposing || !chatAvailable() || !vaults.activeVaultId() ||
				navigation.nameDialogVisible() || vaults.dialogOpen() || settingsOpen() || studies.open() || noteDeletion.open() || noteDeletion.pending() || updates.installing()) return;
			if (!matchesAiChatShortcut(event, preferences.aiChatShortcut())) return;
			event.preventDefault();
			event.stopPropagation();
			if (!event.repeat) setChatOpen((open) => !open);
		};
		addEventListener("keydown", onAiShortcut, true);
		onCleanup(() => removeEventListener("keydown", onAiShortcut, true));

		const onCanvasLayoutShortcut = (event: KeyboardEvent) => {
			if (event.defaultPrevented || event.isComposing || !vaults.activeVaultId() || navigation.route() !== "canvas" || settingsOpen() || chatOpen() ||
				kanban.open() || pdfs.open() || pomodoro.open() || transformOpen() || vaults.dialogOpen() || studies.open() || noteDeletion.open() ||
				noteDeletion.pending() || navigation.nameDialogVisible() || updates.installing()) return;
			if (!matchesCanvasLayoutShortcut(event, preferences.canvasLayoutShortcut())) return;
			event.preventDefault();
			event.stopPropagation();
			if (!event.repeat) preferences.setCanvasLayout(preferences.canvasLayout() === "static" ? "dynamic" : "static");
		};
		addEventListener("keydown", onCanvasLayoutShortcut, true);
		onCleanup(() => removeEventListener("keydown", onCanvasLayoutShortcut, true));

		const onShortcut = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			if (vaults.dialogOpen()) {
				vaults.closeDialog();
			} else if (settingsOpen()) {
				setSettingsOpen(false);
			} else if (chatOpen()) {
				setChatOpen(false);
			} else if (kanban.open()) {
				kanban.setOpen(false);
			} else if (pdfs.open()) {
				pdfs.setOpen(false);
			} else if (pomodoro.open()) {
				pomodoro.setOpen(false);
			} else if (transformOpen()) {
				setTransformOpen(false);
			} else {
				navigation.handleEscape();
			}
		};
		addEventListener("keydown", onShortcut);
		onCleanup(() => removeEventListener("keydown", onShortcut));
	});

	createEffect(() => {
		document.documentElement.lang = t("locale");
		const appName = t("appName");
		const selected = navigation.selectedNote();
		const title = navigation.route() === "note" && selected
			? notes.notes().find((note) => note.id === selected.id)?.displayTitle ?? selected.title
			: undefined;
		document.title = title ? `${title} · ${appName}` : appName;
	});

	const selectVault = async (vault: Vault): Promise<void> => {
		if (vaultActionPending() || canvasHistory.mutating() || noteReferences.pending() || navigation.savingName()) return;
		setVaultActionPending(true);
		try {
			if (!(await beforeShutdown())) return;
			const previousId = vaults.activeVaultId();
			if (previousId && previousId !== vault.id) {
				try {
					await withCancellableReadsPaused(previousId, () => vaults.select(vault));
				} catch (error) {
					console.error(error);
					notes.reload();
					return;
				}
			} else {
				await vaults.select(vault);
			}
			if (previousId !== vaults.activeVaultId()) {
				navigation.cancelNameDialog();
				navigation.resetToCanvas();
			} else if (previousId && previousId !== vault.id) {
				notes.reload();
			}
		} finally {
			setVaultActionPending(false);
		}
	};
	const openAiNote = async (note: NoteSummary): Promise<void> => {
		const vaultId = vaults.activeVaultId();
		if (!vaultId || !(await beforeShutdown()) || vaultId !== vaults.activeVaultId()) return;
		const current = notes.notes().find((item) => item.id === note.id);
		if (!current) return;
		await navigation.openNote(current);
	};
	const createKanbanNote = async (title: string): Promise<NoteSummary | undefined> => {
		const vaultId = vaults.activeVaultId();
		const normalized = title.trim();
		if (!vaultId || notes.loading() || !normalized || normalized.length > NOTE_TITLE_MAX_LENGTH
			|| !(await beforeShutdown()) || vaultId !== vaults.activeVaultId()) return undefined;
		const existing = notes.notes().find(note => normalizeNoteTitle(note.title) === normalizeNoteTitle(normalized));
		if (existing) return existing;
		const created = await notes.create(normalized);
		if (vaultId !== vaults.activeVaultId()) return undefined;
		return notes.notes().find(note => note.id === created.id);
	};
	const createVault = async (name: string): Promise<boolean> => {
		if (vaultActionPending() || canvasHistory.pending() || noteReferences.pending() || navigation.navigating() || navigation.nameDialog()) return false;
		setVaultActionPending(true);
		try {
			if (!(await beforeShutdown())) return false;
			return await vaults.create(name);
		} finally {
			setVaultActionPending(false);
		}
	};
	const renameVault = async (vault: Vault, name: string): Promise<boolean> => {
		if (vaultActionPending() || canvasHistory.pending() || noteReferences.pending() || navigation.navigating() || navigation.nameDialog()) return false;
		setVaultActionPending(true);
		try {
			if (!(await beforeShutdown())) return false;
			return await vaults.rename(vault, name);
		} finally {
			setVaultActionPending(false);
		}
	};
	const deleteVault = async (vault: Vault): Promise<boolean> => {
		if (vaultActionPending() || canvasHistory.pending() || noteReferences.pending() || navigation.navigating() || navigation.nameDialog()) return false;
		setVaultActionPending(true);
		try {
			if (!(await beforeShutdown())) return false;
			return await vaults.remove(vault);
		} finally {
			setVaultActionPending(false);
		}
	};
	const transformTransferAvailable = () => !transformBusy() && Boolean(vaults.activeVaultId()) && !notes.loading()
		&& !vaultActionPending() && !updates.installing() && !canvasHistory.pending() && !notes.resolvingConflict();
	const selectedTransformNote = () => {
		if (navigation.route() !== "note") return undefined;
		const note = navigation.selectedNote();
		return note && (note.document.format === "omega-document" || note.document.format === "omega-canvas") ? note : undefined;
	};
	const transformNoteKind = (): "text" | "canvas" | undefined => {
		const note = selectedTransformNote();
		if (!note) return undefined;
		return note.document.format === "omega-canvas" ? "canvas" : "text";
	};
	const exportTransform = async (format: NoteFileExtension): Promise<TransformTransferOutcome> => {
		const vaultId = vaults.activeVaultId();
		const note = selectedTransformNote();
		const kind = transformNoteKind();
		if (!vaultId || !note || !kind || !transformTransferAvailable()) {
			return { ok: false, error: "TRANSFORM_TRANSFER_UNAVAILABLE", format };
		}
		if (format === "md" && kind !== "text") {
			return { ok: false, error: "TRANSFORM_EXPORT_UNSUPPORTED", format };
		}
		setTransformBusy(true);
		try {
			const selected = await saveFile(format === "md"
				? {
					title: t("exportMarkdownFile"),
					defaultPath: suggestMarkdownFileName(note.title),
					filters: [{ name: "Markdown", extensions: ["md", "markdown"] }],
				}
				: {
					title: t("exportOmegaFile"),
					defaultPath: suggestOmegaFileName(note.title),
					filters: [{ name: "Ômega Notes", extensions: ["omega"] }],
				});
			if (typeof selected !== "string" || !selected) return { ok: false, cancelled: true, format };
			if (!(await beforeShutdown()) || vaultId !== vaults.activeVaultId()) {
				return { ok: false, error: format === "md" ? "MARKDOWN_EXPORT_FAILED" : "OMEGA_EXPORT_FAILED", format };
			}
			if (format === "md") await exportNoteMarkdownCommand(vaultId, note.id, selected);
			else await exportNoteOmegaCommand(vaultId, note.id, selected);
			return { ok: true, format };
		} catch (error) {
			console.error(error);
			return { ok: false, error: format === "md" ? "MARKDOWN_EXPORT_FAILED" : "OMEGA_EXPORT_FAILED", format };
		} finally {
			setTransformBusy(false);
		}
	};
	const runTransformImport = async (vaultId: string, sourcePath: string): Promise<TransformTransferOutcome> => {
		const format: NoteFileExtension | undefined = isOmegaNotePath(sourcePath)
			? "omega"
			: isMarkdownNotePath(sourcePath) ? "md" : undefined;
		if (!format) return { ok: false, error: "TRANSFORM_IMPORT_UNSUPPORTED" };
		if (transformNoteKind() === "canvas" && format !== "omega") {
			return { ok: false, error: "TRANSFORM_IMPORT_UNSUPPORTED", format };
		}
		try {
			if (!(await beforeShutdown()) || vaultId !== vaults.activeVaultId()) {
				return { ok: false, error: format === "md" ? "MARKDOWN_IMPORT_FAILED" : "OMEGA_IMPORT_FAILED", format };
			}
			if (format === "md") await importMarkdownNoteCommand(vaultId, sourcePath);
			else await importOmegaNoteCommand(vaultId, sourcePath);
			notes.reload();
			return { ok: true, format };
		} catch (error) {
			console.error(error);
			return { ok: false, error: format === "md" ? "MARKDOWN_IMPORT_FAILED" : "OMEGA_IMPORT_FAILED", format };
		}
	};
	const importTransform = async (): Promise<TransformTransferOutcome> => {
		const vaultId = vaults.activeVaultId();
		if (!vaultId || !transformTransferAvailable()) return { ok: false, error: "TRANSFORM_TRANSFER_UNAVAILABLE" };
		setTransformBusy(true);
		try {
			const filters = transformNoteKind() === "canvas"
				? [{ name: "Ômega Notes", extensions: ["omega"] }]
				: [{ name: "Notas e Markdown", extensions: ["omega", "md", "markdown"] }];
			const selected = await open({ title: t("importNoteFile"), filters });
			if (typeof selected !== "string" || !selected) return { ok: false, cancelled: true };
			return await runTransformImport(vaultId, selected);
		} catch (error) {
			console.error(error);
			return { ok: false, error: "TRANSFORM_IMPORT_FAILED" };
		} finally {
			setTransformBusy(false);
		}
	};
	const importTransformFromPath = async (sourcePath: string): Promise<TransformTransferOutcome> => {
		const vaultId = vaults.activeVaultId();
		if (!vaultId || !sourcePath || !transformTransferAvailable()) {
			return { ok: false, error: "TRANSFORM_TRANSFER_UNAVAILABLE" };
		}
		setTransformBusy(true);
		try {
			return await runTransformImport(vaultId, sourcePath);
		} finally {
			setTransformBusy(false);
		}
	};
	return {
		studies, canGenerateStudy, studyConnected, studyAiBusy, openStudyNote,
		noteDeletion, requestDeleteNote,
		noteReferences,
		canvasHistory,
		aiChat, aiChatLoaded: () => Boolean(aiChatLazy.controller()), chatOpen, setChatOpen, chatAvailable,
		kanban, toggleKanban, pdfs, togglePdfLibrary, pomodoro, togglePomodoro,
		transformOpen, setTransformOpen, toggleTransform,
		openAiNote, createKanbanNote,
		updates,
		registerBeforeShutdown: (save?: () => Promise<boolean>) => { saveNoteTitle = save; },
		vaults, toggleVaultDialog,
		notes,
		preferences,
		windowControls,
		navigation, createNoteAtCanvas, requestRenameNote,
		temporaryReading,
		settingsOpen,
		setSettingsOpen,
		settingsCategory,
		setSettingsCategory,
		toggleSettings,
		vaultActionPending,
		transformBusy,
		transformNoteKind,
		exportTransform,
		importTransform,
		importTransformFromPath,
		deleteMediaFromAllVaults,
		selectVault,
		createVault,
		renameVault,
		deleteVault,
		t,
	};
};
