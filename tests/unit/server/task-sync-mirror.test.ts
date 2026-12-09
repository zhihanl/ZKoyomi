import { describe, expect, it } from 'vitest';
import {
	UPCOMING_OCCURRENCES,
	planTaskMirror
} from '#lib/server/task-sync/mirror.js';

const now = Date.parse('2026-05-01T12:00:00Z');

function object(...components: string[][]) {
	return {
		url: 'https://calendar.example/tasks/series.ics',
		data: [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			...components.flatMap((lines) => ['BEGIN:VTODO', ...lines, 'END:VTODO']),
			'END:VCALENDAR',
			''
		].join('\r\n')
	};
}

const series = [
	'UID:series',
	'SUMMARY:Water plants',
	'DTSTART;VALUE=DATE:20260420',
	'RRULE:FREQ=DAILY'
];

function plan(components: string[][], existing: Record<string, string[]> = {}) {
	return planTaskMirror({
		objects: [object(...components)],
		taskCalendarIdentity: 'a'.repeat(64),
		existing: new Map(
			Object.entries(existing).map(([uid, keys]) => [uid, new Set(keys)])
		),
		now,
		floatingZone: 'UTC'
	});
}

describe('task mirror planning', () => {
	it('mirrors the next upcoming occurrences and keeps mirrored past ones', () => {
		const result = plan([series], { series: ['2026-04-25', '2026-03-01'] });
		expect(result.events.map((event) => event.occurrence)).toEqual([
			'2026-04-25',
			'2026-05-01',
			'2026-05-02',
			'2026-05-03',
			'2026-05-04',
			'2026-05-05',
			'2026-05-06',
			'2026-05-07'
		]);
		expect(UPCOMING_OCCURRENCES).toBe(7);
		expect(new Set(result.events.map((event) => event.id)).size).toBe(8);
		expect(result.issues).toEqual([]);
	});

	it('applies exclusions and overrides to occurrences', () => {
		const alarm = (trigger: string) => [
			'BEGIN:VALARM',
			'ACTION:DISPLAY',
			`TRIGGER:${trigger}`,
			'DESCRIPTION:Ping',
			'END:VALARM'
		];
		const result = plan([
			[...series, 'EXDATE;VALUE=DATE:20260502', ...alarm('-P1D')],
			[
				'UID:series',
				'RECURRENCE-ID;VALUE=DATE:20260503',
				'SUMMARY:Water plants early',
				'STATUS:COMPLETED',
				'DTSTART;VALUE=DATE:20260503',
				...alarm('-P2D')
			]
		]);
		expect(result.events.map((event) => event.occurrence)).not.toContain(
			'2026-05-02'
		);
		expect(
			result.events.find((event) => event.occurrence === '2026-05-03')?.fields
		).toMatchObject({
			title: 'Water plants early',
			status: 'COMPLETED',
			reminders: [{ method: 'popup', minutes: 2880 }]
		});
		expect(
			result.events.find((event) => event.occurrence === '2026-05-04')?.fields
				.reminders
		).toEqual([{ method: 'popup', minutes: 1440 }]);
		expect(result.events).toHaveLength(7);
	});

	it('stops adding upcoming occurrences once a series is closed', () => {
		const result = plan([[...series, 'STATUS:COMPLETED']], {
			series: ['2026-04-25', '2026-05-03']
		});
		expect(result.events.map((event) => event.occurrence)).toEqual([
			'2026-04-25'
		]);
	});

	it('reports unsupported series and preserves their existing events', () => {
		const result = plan([
			['UID:no-start', 'RRULE:FREQ=DAILY', 'DUE;VALUE=DATE:20260601'],
			['UID:too-many', 'DTSTART:19000101T000000Z', 'RRULE:FREQ=MINUTELY']
		]);
		expect(result.events).toEqual([]);
		expect(result.issues).toMatchObject([
			{ type: 'unsupported', taskIds: ['no-start', 'too-many'] }
		]);
		expect([...result.preservedUids]).toEqual(['no-start', 'too-many']);
		expect(result.deleteOrphans).toBe(true);
	});
});
