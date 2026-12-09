import { describe, expect, it, vi } from 'vitest';
import {
	defaultTimeAxisPreferences,
	readTimeAxisPreferences,
	saveTimeAxisPreferences,
	timeAxisPreferenceKey,
	validateTimeAxisPreferences
} from '#lib/calendar/time-axis-preferences.js';

describe('time-axis preferences', () => {
	const availableZones = new Set(['UTC', 'America/Los_Angeles', 'Asia/Tokyo']);

	it('defaults to an expanded axis with no secondary zones', () => {
		expect(
			readTimeAxisPreferences({ getItem: () => null }, availableZones)
		).toEqual(defaultTimeAxisPreferences);
	});

	it('persists and restores order and collapsed state', () => {
		let saved = '';
		const setItem = vi.fn((_key: string, value: string) => {
			saved = value;
		});
		const preferences = {
			version: 1 as const,
			timeZones: ['Asia/Tokyo', 'America/Los_Angeles'],
			collapsed: true
		};

		saveTimeAxisPreferences({ setItem }, preferences, availableZones);

		expect(setItem).toHaveBeenCalledWith(
			timeAxisPreferenceKey,
			JSON.stringify(preferences)
		);
		expect(
			readTimeAxisPreferences({ getItem: () => saved }, availableZones)
		).toEqual(preferences);
	});

	it('omits unsupported zones and duplicate identifiers while preserving order', () => {
		expect(
			validateTimeAxisPreferences(
				{
					version: 1,
					timeZones: ['Asia/Tokyo', 'Invalid/Zone', 'UTC', 'Asia/Tokyo'],
					collapsed: false
				},
				availableZones
			).timeZones
		).toEqual(['Asia/Tokyo', 'UTC']);
	});

	it('rejects malformed configuration and reports storage failures', () => {
		expect(() =>
			validateTimeAxisPreferences(
				{ version: 1, timeZones: 'UTC', collapsed: false },
				availableZones
			)
		).toThrow(/invalid/);
		expect(() =>
			readTimeAxisPreferences({ getItem: () => '{invalid' }, availableZones)
		).toThrow();
		expect(() =>
			saveTimeAxisPreferences(
				{
					setItem: () => {
						throw new Error('Storage denied');
					}
				},
				defaultTimeAxisPreferences,
				availableZones
			)
		).toThrow('Storage denied');
	});
});
