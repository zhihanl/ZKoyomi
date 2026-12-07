import { describe, expect, it, vi } from 'vitest';
import {
	defaultPreferences,
	preferenceKey,
	readPreferences,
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
});
