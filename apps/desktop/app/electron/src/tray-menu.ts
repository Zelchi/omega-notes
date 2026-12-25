export type TrayIconVariant = 'idle' | 'music' | 'pomodoro' | 'both';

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

export type DynamicTrayLabelsInput = Pick<TrayLabels, 'show' | 'hide' | 'start' | 'pause' | 'musicPlay' | 'musicPause'>;

export const dynamicTrayLabels = (
	labels: DynamicTrayLabelsInput,
	{ visible, pomodoroRunning, musicPlaying }: { visible: boolean; pomodoroRunning: boolean; musicPlaying: boolean },
) => ({
	visibility: visible ? labels.hide : labels.show,
	pomodoro: pomodoroRunning ? labels.pause : labels.start,
	music: musicPlaying ? labels.musicPause : labels.musicPlay,
});

export const trayIconVariant = (
	{ pomodoroRunning, musicPlaying }: { pomodoroRunning: boolean; musicPlaying: boolean },
): TrayIconVariant => {
	if (pomodoroRunning && musicPlaying) return 'both';
	if (pomodoroRunning) return 'pomodoro';
	if (musicPlaying) return 'music';
	return 'idle';
};
