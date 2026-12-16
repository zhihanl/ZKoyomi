import { Temporal } from 'temporal-polyfill';
import { isMutedCalendarIds } from './notifications.js';
import type { CalendarViewMode } from './types.js';
import {
	MAX_REMINDER_MINUTES,
	defaultAllDayReminderTime,
	parseAllDayReminderTime
} from './reminders.js';

export const preferenceKey = 'zkoyomi.general';
export const snapIntervals = [5, 10, 15, 30, 60] as const;
export const themes = [
	{ value: 'system', label: 'System' },
	{ value: 'light', label: 'Light' },
	{ value: 'dark', label: 'Dark' },
	{ value: 'catppuccin-latte', label: 'Catppuccin Latte' },
	{ value: 'catppuccin-frappe', label: 'Catppuccin Frappé' },
	{ value: 'catppuccin-macchiato', label: 'Catppuccin Macchiato' },
	{ value: 'catppuccin-mocha', label: 'Catppuccin Mocha' }
] as const;
export type Theme = (typeof themes)[number]['value'];
export type ResolvedTheme = Exclude<Theme, 'system'>;
export const timeFormats = [
	{ value: '12-hour', label: '12-hour (AM/PM)' },
	{ value: '24-hour', label: '24-hour' }
] as const;
export type TimeFormat = (typeof timeFormats)[number]['value'];
export const calendarViewModes: readonly CalendarViewMode[] = [
	'day',
	'three-day',
	'week'
];
export const startScreens = [
	{ value: 'calendar', label: 'Calendar' },
	{ value: 'inbox', label: 'Inbox' },
	{ value: 'today', label: 'Today' },
	{ value: 'tomorrow', label: 'Tomorrow' }
] as const;
export type StartScreen = (typeof startScreens)[number]['value'];
export interface GeneralPreferences {
	version: 1;
	firstDayOfWeek: number;
	theme: Theme;
	timeZone: string;
	timeFormat: TimeFormat;
	snapMinutes: number;
	/** Quick-add destination; falls back to the first writable task calendar. */
	defaultTaskCalendarId?: string | null;
	/** New-entry destination; falls back to the first visible writable event calendar. */
	defaultEventCalendarId?: string | null;
	/** Calendar grid view shown when the app loads. */
	defaultView?: CalendarViewMode;
	/** Screen shown when the app opens at `/`. */
	startScreen?: StartScreen;
	/** Minutes before the start applied to new events; null for none. */
	defaultEventReminderMinutes?: number | null;
	/** Minutes before the due time applied to new dated tasks; null for none. */
	defaultTaskReminderMinutes?: number | null;
	/** `HH:MM` time of day when all-day reminders are sent on this device. */
	allDayReminderTime?: string;
	/** Calendars excluded from push reminders on this device. */
	mutedCalendarIds?: string[];
	/** Shows the provider's stored data for an entry in the editor. */
	showEntrySource?: boolean;
}
export const defaultPreferences: GeneralPreferences = {
	version: 1,
	firstDayOfWeek: 1,
	theme: 'system',
	timeZone: 'auto',
	timeFormat: '12-hour',
	snapMinutes: 15,
	defaultTaskCalendarId: null,
	defaultEventCalendarId: null,
	defaultView: 'week',
	startScreen: 'calendar',
	defaultEventReminderMinutes: null,
	defaultTaskReminderMinutes: null,
	allDayReminderTime: defaultAllDayReminderTime,
	mutedCalendarIds: [],
	showEntrySource: false
};

function isTheme(value: unknown): value is Theme {
	return themes.some((theme) => theme.value === value);
}

function isStartScreen(value: unknown): value is StartScreen {
	return startScreens.some((screen) => screen.value === value);
}

function isTimeFormat(value: unknown): value is TimeFormat {
	return timeFormats.some((format) => format.value === value);
}

export function resolveTheme(theme: Theme, systemDark: boolean): ResolvedTheme {
	return theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;
}

export function isDarkTheme(theme: ResolvedTheme): boolean {
	return theme !== 'light' && theme !== 'catppuccin-latte';
}

function optionalMinutes(value: object, key: string): number | null {
	const minutes = (value as Record<string, unknown>)[key];
	if (minutes === undefined || minutes === null) return null;
	if (
		typeof minutes !== 'number' ||
		!Number.isInteger(minutes) ||
		minutes < 0 ||
		minutes > MAX_REMINDER_MINUTES
	)
		throw new TypeError('Default reminder is invalid');
	return minutes;
}

function allDayTime(value: object): string {
	const time = (value as Record<string, unknown>).allDayReminderTime;
	if (time === undefined) return defaultAllDayReminderTime;
	if (!parseAllDayReminderTime(time))
		throw new TypeError('All-day reminder time is invalid');
	return time as string;
}

function optionalId(value: object, key: string): string | null {
	const id = (value as Record<string, unknown>)[key];
	if (id === undefined || id === null) return null;
	if (typeof id !== 'string')
		throw new TypeError('General preferences are invalid');
	return id;
}

export function validatePreferences(value: unknown): GeneralPreferences {
	if (
		typeof value !== 'object' ||
		value === null ||
		!('version' in value) ||
		value.version !== 1 ||
		!('firstDayOfWeek' in value) ||
		typeof value.firstDayOfWeek !== 'number' ||
		!Number.isInteger(value.firstDayOfWeek) ||
		value.firstDayOfWeek < 1 ||
		value.firstDayOfWeek > 7 ||
		!('theme' in value) ||
		!isTheme(value.theme) ||
		!('timeZone' in value) ||
		typeof value.timeZone !== 'string' ||
		('timeFormat' in value && !isTimeFormat(value.timeFormat)) ||
		!('snapMinutes' in value) ||
		!snapIntervals.some((step) => step === value.snapMinutes) ||
		('defaultTaskCalendarId' in value &&
			value.defaultTaskCalendarId !== null &&
			value.defaultTaskCalendarId !== undefined &&
			typeof value.defaultTaskCalendarId !== 'string') ||
		('defaultView' in value &&
			value.defaultView !== undefined &&
			!calendarViewModes.some((mode) => mode === value.defaultView)) ||
		('startScreen' in value &&
			value.startScreen !== undefined &&
			!isStartScreen(value.startScreen)) ||
		('showEntrySource' in value &&
			value.showEntrySource !== undefined &&
			typeof value.showEntrySource !== 'boolean')
	) {
		throw new TypeError('General preferences are invalid');
	}
	const mutedCalendarIds =
		'mutedCalendarIds' in value && value.mutedCalendarIds !== undefined
			? value.mutedCalendarIds
			: [];
	if (!isMutedCalendarIds(mutedCalendarIds))
		throw new TypeError('Muted calendar IDs are invalid');
	if (value.timeZone !== 'auto') {
		try {
			Temporal.Now.zonedDateTimeISO(value.timeZone);
		} catch {
			throw new TypeError('Display time zone is invalid');
		}
	}
	return {
		version: 1,
		firstDayOfWeek: value.firstDayOfWeek,
		theme: value.theme,
		timeZone: value.timeZone,
		timeFormat:
			'timeFormat' in value && isTimeFormat(value.timeFormat)
				? value.timeFormat
				: '12-hour',
		snapMinutes: Number(value.snapMinutes),
		defaultTaskCalendarId: optionalId(value, 'defaultTaskCalendarId'),
		defaultEventCalendarId: optionalId(value, 'defaultEventCalendarId'),
		defaultView:
			'defaultView' in value && value.defaultView !== undefined
				? (value.defaultView as CalendarViewMode)
				: 'week',
		startScreen:
			'startScreen' in value && isStartScreen(value.startScreen)
				? value.startScreen
				: 'calendar',
		defaultEventReminderMinutes: optionalMinutes(
			value,
			'defaultEventReminderMinutes'
		),
		defaultTaskReminderMinutes: optionalMinutes(
			value,
			'defaultTaskReminderMinutes'
		),
		allDayReminderTime: allDayTime(value),
		mutedCalendarIds: [...new Set(mutedCalendarIds)],
		showEntrySource:
			'showEntrySource' in value && value.showEntrySource === true
	};
}

/** The reminder list a new entry starts with, when its calendar supports reminders. */
export function defaultReminders<
	T extends { capabilities?: { reminders: string } }
>(
	preferences: Pick<
		GeneralPreferences,
		'defaultEventReminderMinutes' | 'defaultTaskReminderMinutes'
	>,
	kind: 'event' | 'task',
	calendar: T | null | undefined,
	dated = true
): { method: 'popup'; minutes: number }[] {
	if (!dated || calendar?.capabilities?.reminders !== 'read-write') return [];
	const minutes =
		kind === 'event'
			? preferences.defaultEventReminderMinutes
			: preferences.defaultTaskReminderMinutes;
	return minutes === null || minutes === undefined
		? []
		: [{ method: 'popup', minutes }];
}

export function readPreferences(
	storage: Pick<Storage, 'getItem'>
): GeneralPreferences {
	const raw = storage.getItem(preferenceKey);
	return raw === null
		? { ...defaultPreferences }
		: validatePreferences(JSON.parse(raw));
}

export function savePreferences(
	storage: Pick<Storage, 'setItem'>,
	preferences: GeneralPreferences
): void {
	storage.setItem(
		preferenceKey,
		JSON.stringify(validatePreferences(preferences))
	);
}

/**
 * The calendar quick-add uses outside calendar views: the preferred one when
 * it is still writable and supports tasks, otherwise the first that is.
 */
export function resolveDefaultTaskCalendar<
	T extends { id: string; readOnly: boolean; supports: { tasks: boolean } }
>(calendars: readonly T[], preferredId: string | null | undefined): T | null {
	const writable = calendars.filter(
		(calendar) => calendar.supports.tasks && !calendar.readOnly
	);
	return (
		writable.find((calendar) => calendar.id === preferredId) ??
		writable[0] ??
		null
	);
}

/**
 * The calendar new entries are created in: the preferred one when it is still
 * writable and supports events, otherwise the first that is.
 */
export function resolveDefaultEventCalendar<
	T extends { id: string; readOnly: boolean; supports: { events: boolean } }
>(calendars: readonly T[], preferredId: string | null | undefined): T | null {
	const writable = calendars.filter(
		(calendar) => calendar.supports.events && !calendar.readOnly
	);
	return (
		writable.find((calendar) => calendar.id === preferredId) ??
		writable[0] ??
		null
	);
}
