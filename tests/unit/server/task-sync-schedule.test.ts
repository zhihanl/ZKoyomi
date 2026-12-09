import ICAL from 'ical.js';
import { describe, expect, it } from 'vitest';
import {
	caldavTaskSchedule,
	googleEventSchedule,
	googleSchedulePatch,
	sameSchedule
} from '#lib/server/task-sync/schedule.js';

function task(...lines: string[]): ICAL.Component {
	return new ICAL.Component(
		ICAL.parse(['BEGIN:VTODO', 'UID:test', ...lines, 'END:VTODO'].join('\r\n'))
	);
}

describe('sync schedule projection', () => {
	it.each([
		[
			['DTSTART:20261207T090000Z', 'DUE:20261207T110000Z'],
			'2026-12-07T09:00:00+00:00',
			'2026-12-07T11:00:00+00:00'
		],
		[
			['DTSTART:20261207T090000Z', 'DURATION:PT2H'],
			'2026-12-07T09:00:00+00:00',
			'2026-12-07T11:00:00+00:00'
		],
		[
			['DTSTART:20261207T090000Z'],
			'2026-12-07T09:00:00+00:00',
			'2026-12-07T09:30:00+00:00'
		],
		[
			['DUE:20261207T110000Z'],
			'2026-12-07T10:30:00+00:00',
			'2026-12-07T11:00:00+00:00'
		]
	])(
		'projects timed task shapes and round-trips the schedule',
		(lines, start, end) => {
			const schedule = caldavTaskSchedule(task(...lines), 'UTC');
			if (!schedule) throw new Error('Expected a schedule');
			const event = googleSchedulePatch(schedule);
			expect(event.start?.dateTime).toBe(start);
			expect(event.end?.dateTime).toBe(end);
			expect(sameSchedule(schedule, googleEventSchedule(event))).toBe(true);
		}
	);

	it('projects all-day inclusive due dates to Google exclusive end dates', () => {
		const schedule = caldavTaskSchedule(
			task('DTSTART;VALUE=DATE:20261207', 'DUE;VALUE=DATE:20261209'),
			'UTC'
		);
		if (!schedule) throw new Error('Expected a schedule');
		expect(googleSchedulePatch(schedule)).toEqual({
			start: { date: '2026-12-07' },
			end: { date: '2026-12-10' }
		});
		expect(
			sameSchedule(schedule, googleEventSchedule(googleSchedulePatch(schedule)))
		).toBe(true);
	});

	it('preserves local time zones across the daylight-saving transition', () => {
		const schedule = caldavTaskSchedule(
			task(
				'DTSTART;TZID=America/New_York:20260308T013000',
				'DUE;TZID=America/New_York:20260308T033000'
			),
			'UTC'
		);
		if (!schedule) throw new Error('Expected a schedule');
		const event = googleSchedulePatch(schedule);
		expect(event).toEqual({
			start: {
				dateTime: '2026-03-08T01:30:00-05:00',
				timeZone: 'America/New_York'
			},
			end: {
				dateTime: '2026-03-08T03:30:00-04:00',
				timeZone: 'America/New_York'
			}
		});
		expect(sameSchedule(schedule, googleEventSchedule(event))).toBe(true);
	});

	it('does not silently accept undated or invalid schedules', () => {
		expect(caldavTaskSchedule(task(), 'UTC')).toBeNull();
		expect(() =>
			caldavTaskSchedule(
				task('DTSTART:20261207T120000Z', 'DUE:20261207T110000Z'),
				'UTC'
			)
		).toThrow('end must follow start');
		expect(() =>
			googleEventSchedule({
				start: { date: '2026-12-07' },
				end: { dateTime: '2026-12-07T11:00:00Z' }
			})
		).toThrow('different date types');
		expect(() =>
			googleEventSchedule({
				start: { dateTime: '2026-12-07T09:00:00' },
				end: { dateTime: '2026-12-07T10:00:00' }
			})
		).toThrow('time zone is missing');
		expect(() =>
			googleEventSchedule({
				start: {
					dateTime: '2026-11-01T01:30:00',
					timeZone: 'America/New_York'
				},
				end: { dateTime: '2026-11-01T02:30:00', timeZone: 'America/New_York' }
			})
		).toThrow();
	});
});
