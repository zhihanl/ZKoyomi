import { describe, expect, it, vi } from 'vitest';
import {
	defaultPreferences,
	defaultReminders,
	isDarkTheme,
	preferenceKey,
	readPreferences,
	resolveTheme,
	resolveDefaultEventCalendar,
	resolveDefaultTaskCalendar,
	savePreferences,
	validatePreferences
} from '#lib/calendar/preferences.js';

describe('General preferences', () => {
	it('defaults calendar notifications to enabled and persists validated exclusions', () => {
		expect(
			validatePreferences({
				...defaultPreferences,
				mutedCalendarIds: undefined
			}).mutedCalendarIds
		).toEqual([]);
		let saved = '';
		savePreferences(
			{ setItem: (_key, value) => (saved = value) },
			{
				...defaultPreferences,
				mutedCalendarIds: ['work', 'work', 'unavailable']
			}
		);
		expect(readPreferences({ getItem: () => saved }).mutedCalendarIds).toEqual([
			'work',
			'unavailable'
		]);
		for (const mutedCalendarIds of [null, 'work', [1], [''], ['  ']]) {
			expect(() =>
				validatePreferences({ ...defaultPreferences, mutedCalendarIds })
			).toThrow(/invalid/);
		}
	});

	it('round-trips browser preferences in a separate storage key', () => {
		let saved = '';
		const setItem = vi.fn((_key: string, value: string) => {
			saved = value;
		});
		const preferences = {
			...defaultPreferences,
			firstDayOfWeek: 7,
			theme: 'dark' as const,
			timeZone: 'America/New_York',
			snapMinutes: 30
		};
		savePreferences({ setItem }, preferences);
		expect(setItem).toHaveBeenCalledWith(
			preferenceKey,
			JSON.stringify(preferences)
		);
		expect(readPreferences({ getItem: () => saved })).toEqual(preferences);
	});
	it('reports invalid values and storage failures rather than silently succeeding', () => {
		expect(() =>
			validatePreferences({ ...defaultPreferences, snapMinutes: 0 })
		).toThrow(/invalid/);
		expect(() =>
			validatePreferences({ ...defaultPreferences, timeZone: 'Invalid/Zone' })
		).toThrow(/time zone/);
		expect(() => readPreferences({ getItem: () => '{invalid' })).toThrow();
		expect(() =>
			savePreferences(
				{
					setItem: () => {
						throw new Error('Storage denied');
					}
				},
				defaultPreferences
			)
		).toThrow('Storage denied');
	});
	it('reads preferences saved before the default task calendar existed', () => {
		const legacy = JSON.stringify({
			version: 1,
			firstDayOfWeek: 1,
			theme: 'light',
			timeZone: 'auto',
			snapMinutes: 15
		});
		expect(
			readPreferences({ getItem: () => legacy }).defaultTaskCalendarId
		).toBe(null);
		expect(readPreferences({ getItem: () => legacy })).toMatchObject({
			defaultEventCalendarId: null,
			defaultView: 'week',
			timeFormat: '12-hour'
		});
		expect(
			validatePreferences({ ...defaultPreferences, timeFormat: '24-hour' })
				.timeFormat
		).toBe('24-hour');
		expect(() =>
			validatePreferences({ ...defaultPreferences, timeFormat: '24h' })
		).toThrow(/invalid/);
		expect(() =>
			validatePreferences({ ...defaultPreferences, defaultTaskCalendarId: 4 })
		).toThrow(/invalid/);
		expect(() =>
			validatePreferences({ ...defaultPreferences, defaultEventCalendarId: 4 })
		).toThrow(/invalid/);
		expect(() =>
			validatePreferences({ ...defaultPreferences, defaultView: 'month' })
		).toThrow(/invalid/);
		expect(
			validatePreferences({ ...defaultPreferences, defaultView: 'three-day' })
				.defaultView
		).toBe('three-day');
	});

	it('validates the startup screen and raw entry data debugging flag', () => {
		const legacy = JSON.stringify({
			version: 1,
			firstDayOfWeek: 1,
			theme: 'light',
			timeZone: 'auto',
			snapMinutes: 15
		});
		expect(readPreferences({ getItem: () => legacy })).toMatchObject({
			startScreen: 'calendar',
			showEntrySource: false
		});
		expect(
			validatePreferences({
				...defaultPreferences,
				startScreen: 'today',
				showEntrySource: true
			})
		).toMatchObject({ startScreen: 'today', showEntrySource: true });
		expect(() =>
			validatePreferences({ ...defaultPreferences, startScreen: 'tasks' })
		).toThrow(/invalid/);
		expect(() =>
			validatePreferences({ ...defaultPreferences, showEntrySource: 'yes' })
		).toThrow(/invalid/);
	});

	it('validates reminder defaults and the all-day reminder time', () => {
		const legacy = JSON.stringify({
			version: 1,
			firstDayOfWeek: 1,
			theme: 'light',
			timeZone: 'auto',
			snapMinutes: 15
		});
		expect(readPreferences({ getItem: () => legacy })).toMatchObject({
			defaultEventReminderMinutes: null,
			defaultTaskReminderMinutes: null,
			allDayReminderTime: '08:00'
		});
		expect(
			validatePreferences({
				...defaultPreferences,
				defaultEventReminderMinutes: 10,
				defaultTaskReminderMinutes: 1440,
				allDayReminderTime: '07:30'
			})
		).toMatchObject({
			defaultEventReminderMinutes: 10,
			defaultTaskReminderMinutes: 1440,
			allDayReminderTime: '07:30'
		});
		expect(() =>
			validatePreferences({
				...defaultPreferences,
				defaultEventReminderMinutes: -5
			})
		).toThrow(/reminder/i);
		expect(() =>
			validatePreferences({
				...defaultPreferences,
				defaultTaskReminderMinutes: 2.5
			})
		).toThrow(/reminder/i);
		expect(() =>
			validatePreferences({ ...defaultPreferences, allDayReminderTime: '8am' })
		).toThrow(/All-day reminder time/);
	});

	it('applies default reminders only to dated drafts on supporting calendars', () => {
		const preferences = {
			defaultEventReminderMinutes: 10,
			defaultTaskReminderMinutes: 1440
		};
		const supporting = { capabilities: { reminders: 'read-write' } };
		const unsupported = { capabilities: { reminders: 'unsupported' } };
		expect(defaultReminders(preferences, 'event', supporting)).toEqual([
			{ method: 'popup', minutes: 10 }
		]);
		expect(defaultReminders(preferences, 'task', supporting)).toEqual([
			{ method: 'popup', minutes: 1440 }
		]);
		expect(defaultReminders(preferences, 'task', supporting, false)).toEqual(
			[]
		);
		expect(defaultReminders(preferences, 'event', unsupported)).toEqual([]);
		expect(defaultReminders(preferences, 'event', null)).toEqual([]);
		expect(
			defaultReminders(
				{ defaultEventReminderMinutes: null, defaultTaskReminderMinutes: null },
				'event',
				supporting
			)
		).toEqual([]);
	});

	it('resolves System by operating-system scheme and keeps explicit themes', () => {
		expect(resolveTheme('system', false)).toBe('light');
		expect(resolveTheme('system', true)).toBe('dark');
		expect(resolveTheme('catppuccin-mocha', false)).toBe('catppuccin-mocha');
		expect(isDarkTheme('catppuccin-latte')).toBe(false);
		expect(isDarkTheme('catppuccin-frappe')).toBe(true);
	});

	it('rejects unknown themes while preserving older saved theme values', () => {
		expect(
			validatePreferences({ ...defaultPreferences, theme: 'catppuccin-mocha' })
				.theme
		).toBe('catppuccin-mocha');
		expect(() =>
			validatePreferences({ ...defaultPreferences, theme: 'catppuccin' })
		).toThrow(/invalid/);
		const legacy = JSON.stringify({
			version: 1,
			firstDayOfWeek: 1,
			theme: 'dark',
			timeZone: 'auto',
			snapMinutes: 15
		});
		expect(readPreferences({ getItem: () => legacy }).theme).toBe('dark');
	});

	it('falls back to the first writable event calendar', () => {
		const calendars = [
			{ id: 'tasks', readOnly: false, supports: { events: false } },
			{ id: 'holidays', readOnly: true, supports: { events: true } },
			{ id: 'work', readOnly: false, supports: { events: true } },
			{ id: 'home', readOnly: false, supports: { events: true } }
		];
		expect(resolveDefaultEventCalendar(calendars, 'home')?.id).toBe('home');
		expect(resolveDefaultEventCalendar(calendars, 'holidays')?.id).toBe('work');
		expect(resolveDefaultEventCalendar(calendars, 'tasks')?.id).toBe('work');
		expect(resolveDefaultEventCalendar(calendars, null)?.id).toBe('work');
		expect(resolveDefaultEventCalendar(calendars.slice(0, 2), null)).toBeNull();
	});

	it('falls back to the first writable task calendar', () => {
		const calendars = [
			{ id: 'events', readOnly: false, supports: { tasks: false } },
			{ id: 'shared', readOnly: true, supports: { tasks: true } },
			{ id: 'work', readOnly: false, supports: { tasks: true } },
			{ id: 'home', readOnly: false, supports: { tasks: true } }
		];
		expect(resolveDefaultTaskCalendar(calendars, 'home')?.id).toBe('home');
		expect(resolveDefaultTaskCalendar(calendars, 'shared')?.id).toBe('work');
		expect(resolveDefaultTaskCalendar(calendars, 'gone')?.id).toBe('work');
		expect(resolveDefaultTaskCalendar(calendars, null)?.id).toBe('work');
		expect(resolveDefaultTaskCalendar(calendars.slice(0, 2), null)).toBeNull();
	});
});
