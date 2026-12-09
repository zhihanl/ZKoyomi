import { describe, expect, it } from 'vitest';
import {
	describeTimeZone,
	searchTimeZones,
	suggestedTimeZones,
	supportedTimeZones,
	timeZoneOffset
} from '#lib/calendar/time-zones.js';

describe('time-zone helpers', () => {
	it('includes UTC and the browser zone in supported zones', () => {
		const zones = supportedTimeZones();

		expect(zones).toContain('UTC');
		expect(zones).toContain(Intl.DateTimeFormat().resolvedOptions().timeZone);
	});

	it('describes a zone with a city, long name, short name, and offset', () => {
		expect(
			describeTimeZone('America/Los_Angeles', new Date('2026-01-15T12:00Z'))
		).toMatchObject({
			id: 'America/Los_Angeles',
			city: 'Los Angeles',
			name: 'Pacific Standard Time',
			shortName: 'PST',
			offset: 'GMT-08:00'
		});
	});

	it.each([
		['Asia/Tokyo', 'JST'],
		['Asia/Singapore', 'SGT'],
		['America/Los_Angeles', 'PDT'],
		['Etc/GMT+9', 'GMT-9']
	])('uses a compact clock label for %s', (zone, label) => {
		expect(
			describeTimeZone(zone, new Date('2026-07-15T12:00Z')).shortName
		).toBe(label);
	});

	it('searches zone identifiers, cities, names, and offsets', () => {
		const zones = ['America/Los_Angeles', 'Asia/Tokyo'];

		expect(
			searchTimeZones('los angeles', zones).map((zone) => zone.id)
		).toEqual(['America/Los_Angeles']);
		expect(
			searchTimeZones('Japan Standard Time', zones).map((zone) => zone.id)
		).toEqual(['Asia/Tokyo']);
		expect(searchTimeZones('GMT-08:00', zones).map((zone) => zone.id)).toEqual([
			'America/Los_Angeles'
		]);
		for (const query of ['JST', 'GMT+9']) {
			expect(searchTimeZones(query, zones).map((zone) => zone.id)).toEqual([
				'Asia/Tokyo'
			]);
		}
	});

	it('uses the offset applicable at the given instant', () => {
		expect(
			timeZoneOffset('America/Los_Angeles', new Date('2026-01-15T12:00Z'))
		).toBe('GMT-08:00');
		expect(
			timeZoneOffset('America/Los_Angeles', new Date('2026-07-15T12:00Z'))
		).toBe('GMT-07:00');
	});

	it('suggests the browser zone and nearby zones for its region', () => {
		expect(
			suggestedTimeZones('America/Los_Angeles', [
				'America/Los_Angeles',
				'America/New_York',
				'Europe/London',
				'UTC'
			])
		).toEqual(['America/Los_Angeles', 'America/New_York']);
	});
});
