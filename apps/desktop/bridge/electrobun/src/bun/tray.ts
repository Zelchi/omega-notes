export type TrayIconVariant = "idle" | "music" | "pomodoro" | "both";

export type TrayLabels = {
	show: string;
	hide: string;
	start: string;
	pause: string;
	reset: string;
	musicPlay: string;
	musicPause: string;
	musicNext: string;
	update: string;
	exit: string;
};

export const defaultTrayLabels: TrayLabels = {
	show: "Show",
	hide: "Hide",
	start: "Start timer",
	pause: "Pause timer",
	reset: "Reset timer",
	musicPlay: "Play music",
	musicPause: "Pause music",
	musicNext: "Next station",
	update: "Update",
	exit: "Exit",
};

export const dynamicTrayLabels = (
	labels: TrayLabels,
	state: { visible: boolean; pomodoroRunning: boolean; musicPlaying: boolean },
) => ({
	visibility: state.visible ? labels.hide : labels.show,
	pomodoro: state.pomodoroRunning ? labels.pause : labels.start,
	music: state.musicPlaying ? labels.musicPause : labels.musicPlay,
});

export const trayIconVariant = (state: { pomodoroRunning: boolean; musicPlaying: boolean }): TrayIconVariant => {
	if (state.pomodoroRunning && state.musicPlaying) return "both";
	if (state.pomodoroRunning) return "pomodoro";
	if (state.musicPlaying) return "music";
	return "idle";
};

export type TrayMenuItem =
	| { type: "divider" }
	| { type: "normal"; label: string; action?: string; enabled?: boolean };

export type TrayLike = {
	setImage(imagePath: string): void;
	setMenu(menu: TrayMenuItem[]): void;
	on(name: "tray-clicked", handler: (event: unknown) => void): void;
	remove?(): void;
};

export type TrayConfiguration = {
	labels: TrayLabels;
	pomodoroRunning: boolean;
	musicPlaying: boolean;
	pomodoroEnabled: boolean;
};

export type TrayControllerOptions = {
	tray: TrayLike;
	icons: Record<TrayIconVariant, string>;
	emitAction: (action: string) => void;
	toggleVisibility: () => void;
	labels?: TrayLabels;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const extractAction = (event: unknown): string => {
	if (typeof event === "string") return event;
	if (!isRecord(event)) return "";
	const data = event["data"];
	if (isRecord(data) && typeof data["action"] === "string") return data["action"];
	if (typeof event["action"] === "string") return event["action"];
	return "";
};

export const validateTrayConfiguration = (value: unknown): TrayConfiguration => {
	if (!isRecord(value) || !isRecord(value["labels"])) throw new Error("Invalid tray configuration");
	const rawLabels = value["labels"];
	const keys: (keyof TrayLabels)[] = ["show", "hide", "start", "pause", "reset", "musicPlay", "musicPause", "musicNext", "update", "exit"];
	const labels = {} as TrayLabels;
	for (const key of keys) {
		const item = rawLabels[key];
		if (typeof item !== "string" || !item.trim() || item.length > 160) throw new Error("Invalid tray configuration");
		labels[key] = item;
	}
	for (const key of ["pomodoroRunning", "musicPlaying", "pomodoroEnabled"]) {
		if (typeof value[key] !== "boolean") throw new Error("Invalid tray configuration");
	}
	return {
		labels,
		pomodoroRunning: value["pomodoroRunning"] as boolean,
		musicPlaying: value["musicPlaying"] as boolean,
		pomodoroEnabled: value["pomodoroEnabled"] as boolean,
	};
};

export class TrayController {
	#tray: TrayLike;
	#icons: Record<TrayIconVariant, string>;
	#emitAction: (action: string) => void;
	#toggleVisibility: () => void;
	labels: TrayLabels;
	visible = false;
	pomodoroRunning = false;
	musicPlaying = false;
	pomodoroEnabled = true;
	iconState: TrayIconVariant = "idle";
	menu: TrayMenuItem[] = [];

	constructor(options: TrayControllerOptions) {
		this.#tray = options.tray;
		this.#icons = options.icons;
		this.#emitAction = options.emitAction;
		this.#toggleVisibility = options.toggleVisibility;
		this.labels = options.labels ?? defaultTrayLabels;
		this.#tray.on("tray-clicked", event => this.handleAction(extractAction(event)));
	}

	setVisible(visible: boolean): void {
		this.visible = visible;
		this.refresh();
	}

	configure(value: unknown): void {
		const next = validateTrayConfiguration(value);
		this.labels = next.labels;
		this.pomodoroRunning = next.pomodoroRunning;
		this.musicPlaying = next.musicPlaying;
		this.pomodoroEnabled = next.pomodoroEnabled;
		this.refresh();
	}

	refresh(): void {
		const nextIcon = trayIconVariant({ pomodoroRunning: this.pomodoroRunning, musicPlaying: this.musicPlaying });
		if (nextIcon !== this.iconState) {
			this.iconState = nextIcon;
			this.#tray.setImage(this.#icons[nextIcon]);
		}
		const labels = dynamicTrayLabels(this.labels, {
			visible: this.visible,
			pomodoroRunning: this.pomodoroRunning,
			musicPlaying: this.musicPlaying,
		});
		this.menu = [
			{ type: "normal", label: labels.visibility, action: "visibility" },
			{ type: "divider" },
			{ type: "normal", label: labels.pomodoro, action: "pomodoro-toggle", enabled: this.pomodoroEnabled },
			{ type: "normal", label: this.labels.reset, action: "pomodoro-reset", enabled: this.pomodoroEnabled },
			{ type: "divider" },
			{ type: "normal", label: labels.music, action: "music-play-pause" },
			{ type: "normal", label: this.labels.musicNext, action: "music-next" },
			{ type: "divider" },
			{ type: "normal", label: this.labels.update, action: "update" },
			{ type: "divider" },
			{ type: "normal", label: this.labels.exit, action: "exit" },
		];
		this.#tray.setMenu(this.menu);
	}

	handleAction(action: string): void {
		if (!action) return;
		if (action === "visibility") {
			this.#toggleVisibility();
			return;
		}
		if (action === "pomodoro-toggle" || action === "pomodoro-reset") {
			if (this.pomodoroEnabled) this.#emitAction(action);
			return;
		}
		if (action === "music-play-pause" || action === "music-next" || action === "update" || action === "exit") {
			this.#emitAction(action);
		}
	}

	dispose(): void {
		this.#tray.remove?.();
	}
}
