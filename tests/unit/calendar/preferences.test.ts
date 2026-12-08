import { describe, expect, it, vi } from 'vitest';
import {
	defaultPreferences,
	preferenceKey,
	readPreferences,
	resolveDefaultTaskCalendar,
	savePreferences,
	validatePreferences
} from '#lib/calendar/preferences.js';

describe('General preferences', () => {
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
		expect(() =>
			validatePreferences({ ...defaultPreferences, defaultTaskCalendarId: 4 })
		).toThrow(/invalid/);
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
