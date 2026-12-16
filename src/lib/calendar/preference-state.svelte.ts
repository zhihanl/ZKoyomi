import {
	defaultPreferences,
	readPreferences,
	savePreferences,
	validatePreferences,
	type GeneralPreferences
} from './preferences.js';
import {
	defaultTimeAxisPreferences,
	readTimeAxisPreferences,
	saveTimeAxisPreferences,
	validateTimeAxisPreferences,
	type TimeAxisPreferences
} from './time-axis-preferences.js';
import {
	defaultShortcutPreferences,
	readShortcutPreferences,
	saveShortcutPreferences,
	validateShortcutPreferences,
	type ShortcutPreferences
} from './shortcuts.js';

export interface PreferenceHost {
	/** Applies a saved General change to the live calendar (view, clock, reminders). */
	afterGeneralChange(
		valid: GeneralPreferences,
		previous: GeneralPreferences
	): void;
}

/**
 * Owns the three browser-stored preference sets and the shared error they
 * report through. Validation and storage failures keep the in-memory values
 * usable, matching the behaviour the Settings panel documents.
 */
export function createPreferenceState(host: PreferenceHost) {
	let preferences = $state<GeneralPreferences>({ ...defaultPreferences });
	let timeAxisPreferences = $state<TimeAxisPreferences>({
		...defaultTimeAxisPreferences
	});
	let shortcutPreferences = $state<ShortcutPreferences>({
		...defaultShortcutPreferences
	});
	let preferenceError = $state<string | null>(null);

	/** Reads every stored preference set once the browser is available. */
	function restore(): void {
		try {
			preferences = readPreferences(localStorage);
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not restore General preferences';
		}
		try {
			timeAxisPreferences = readTimeAxisPreferences(localStorage);
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not restore time-axis preferences';
			timeAxisPreferences = { ...defaultTimeAxisPreferences };
		}
		try {
			shortcutPreferences = readShortcutPreferences(localStorage);
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not restore keyboard shortcuts';
			shortcutPreferences = { ...defaultShortcutPreferences };
		}
	}

	function changePreferences(value: GeneralPreferences): boolean {
		try {
			const valid = validatePreferences(value);
			savePreferences(localStorage, valid);
			const previous = preferences;
			preferences = valid;
			host.afterGeneralChange(valid, previous);
			preferenceError = null;
			return true;
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not save General preferences';
			preferences = { ...preferences };
			return false;
		}
	}

	function changeShortcuts(value: ShortcutPreferences): boolean {
		try {
			const valid = validateShortcutPreferences(value);
			saveShortcutPreferences(localStorage, valid);
			shortcutPreferences = valid;
			preferenceError = null;
			return true;
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not save keyboard shortcuts';
			return false;
		}
	}

	function changeTimeAxisPreferences(value: TimeAxisPreferences): boolean {
		try {
			const valid = validateTimeAxisPreferences(value);
			saveTimeAxisPreferences(localStorage, valid);
			timeAxisPreferences = valid;
			preferenceError = null;
			return true;
		} catch (error) {
			preferenceError =
				error instanceof Error
					? error.message
					: 'Could not save time-axis preferences';
			return false;
		}
	}

	function toggleTimeAxis(): void {
		changeTimeAxisPreferences({
			...timeAxisPreferences,
			collapsed: !timeAxisPreferences.collapsed
		});
	}

	return {
		get preferences() {
			return preferences;
		},
		get timeAxisPreferences() {
			return timeAxisPreferences;
		},
		get shortcutPreferences() {
			return shortcutPreferences;
		},
		get preferenceError() {
			return preferenceError;
		},
		restore,
		changePreferences,
		changeShortcuts,
		changeTimeAxisPreferences,
		toggleTimeAxis
	};
}
