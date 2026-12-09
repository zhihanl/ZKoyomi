import { describe, expect, it } from 'vitest';
import ICAL from 'ical.js';
import { GOOGLE_MAX_REMINDER_MINUTES } from '#lib/calendar/reminders.js';
import {
	MANAGED_EVENT_NOTE,
	caldavTaskFields,
	googleTaskEventPatch,
	googleTaskReminders,
	sameGoogleReminders
} from '#lib/server/task-sync/fields.js';

const taskData = [
	'BEGIN:VCALENDAR',
	'VERSION:2.0',
	'BEGIN:VTODO',
	'UID:task-1',
	'SUMMARY:Prepare report',
	'DESCRIPTION:Notes',
	'LOCATION:Office',
	'STATUS:NEEDS-ACTION',
	'END:VTODO',
	'END:VCALENDAR',
	''
].join('\r\n');

function taskComponent(data: string): ICAL.Component {
	const task = new ICAL.Component(ICAL.parse(data)).getFirstSubcomponent(
		'vtodo'
	);
	if (!task) throw new Error('Test task is missing');
	return task;
}

describe('task sync mirrored fields', () => {
	it.each([
		['NEEDS-ACTION', '⬜'],
		['IN-PROCESS', '🔄'],
		['COMPLETED', '✅'],
		['CANCELLED', '❌']
	] as const)('prefixes %s tasks with %s', (status, prefix) => {
		const task = taskComponent(
			taskData.replace('STATUS:NEEDS-ACTION', `STATUS:${status}`)
		);
		expect(googleTaskEventPatch(caldavTaskFields(task))).toEqual({
			summary: `${prefix} Prepare report`,
			description: `Notes\n\n${MANAGED_EVENT_NOTE}`,
			location: 'Office',
			reminders: { useDefault: false, overrides: [] }
		});
	});

	it('mirrors task reminders with the same lead time before the event start', () => {
		const alarm = (trigger: string, action = 'DISPLAY') =>
			`BEGIN:VALARM\r\nACTION:${action}\r\nTRIGGER${trigger}\r\nDESCRIPTION:Ping\r\nEND:VALARM\r\n`;
		const withStart = taskComponent(
			taskData.replace(
				'END:VTODO',
				`DTSTART:20260601T090000Z\r\nDUE:20260601T100000Z\r\n${alarm(':-PT30M')}${alarm(':-P1D', 'EMAIL')}END:VTODO`
			)
		);
		expect(googleTaskReminders(caldavTaskFields(withStart))).toEqual({
			useDefault: false,
			overrides: [
				{ method: 'popup', minutes: 30 },
				{ method: 'email', minutes: 1440 }
			]
		});
		// Due-only tasks are projected 30 minutes before the due time, so the
		// lead time shrinks by the projection and never fires after the start.
		const dueOnly = taskComponent(
			taskData.replace(
				'END:VTODO',
				`DUE:20260601T170000Z\r\n${alarm(';RELATED=END:-PT40M')}${alarm(';RELATED=END:PT0S')}END:VTODO`
			)
		);
		expect(googleTaskReminders(caldavTaskFields(dueOnly)).overrides).toEqual([
			{ method: 'popup', minutes: 10 },
			{ method: 'popup', minutes: 0 }
		]);
		const dated = taskComponent(
			taskData.replace(
				'END:VTODO',
				`DUE;VALUE=DATE:20260601\r\n${alarm(';RELATED=END:-P1D')}END:VTODO`
			)
		);
		expect(googleTaskReminders(caldavTaskFields(dated)).overrides).toEqual([
			{ method: 'popup', minutes: 1440 }
		]);
		const farAhead = taskComponent(
			taskData.replace(
				'END:VTODO',
				`DTSTART:20260601T090000Z\r\n${alarm(':-P60D')}${alarm(':-P30D')}END:VTODO`
			)
		);
		expect(googleTaskReminders(caldavTaskFields(farAhead)).overrides).toEqual([
			{ method: 'popup', minutes: GOOGLE_MAX_REMINDER_MINUTES }
		]);
	});

	it('compares Google reminders regardless of order and rejects calendar defaults', () => {
		const expected = {
			useDefault: false as const,
			overrides: [
				{ method: 'popup' as const, minutes: 30 },
				{ method: 'email' as const, minutes: 1440 }
			]
		};
		expect(
			sameGoogleReminders(
				{
					useDefault: false,
					overrides: [
						{ method: 'email', minutes: 1440 },
						{ method: 'popup', minutes: 30 }
					]
				},
				expected
			)
		).toBe(true);
		expect(sameGoogleReminders({ useDefault: true }, expected)).toBe(false);
		expect(sameGoogleReminders(undefined, expected)).toBe(false);
		expect(
			sameGoogleReminders(
				{ useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] },
				expected
			)
		).toBe(false);
		expect(
			sameGoogleReminders(
				{ useDefault: false },
				{ useDefault: false, overrides: [] }
			)
		).toBe(true);
	});

	it('uses only the managed note when a task has no description', () => {
		const task = taskComponent(taskData.replace('DESCRIPTION:Notes\r\n', ''));
		expect(googleTaskEventPatch(caldavTaskFields(task)).description).toBe(
			MANAGED_EVENT_NOTE
		);
	});

	it('defaults absent status and rejects unsupported CalDAV task states', () => {
		const noStatus = taskData.replace('STATUS:NEEDS-ACTION\r\n', '');
		expect(caldavTaskFields(taskComponent(noStatus)).status).toBe(
			'NEEDS-ACTION'
		);
		const invalid = taskData.replace('STATUS:NEEDS-ACTION', 'STATUS:TENTATIVE');
		expect(() => caldavTaskFields(taskComponent(invalid))).toThrow(
			'status is unsupported'
		);
	});
});
