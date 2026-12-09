import { Temporal } from 'temporal-polyfill';
import type { CalendarViewMode } from './types.js';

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
	defaultView: 'week'
};

function isTheme(value: unknown): value is Theme {
	return themes.some((theme) => theme.value === value);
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
			!calendarViewModes.some((mode) => mode === value.defaultView))
	) {
		throw new TypeError('General preferences are invalid');
	}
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
				: 'week'
	};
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
