import { describe, expect, it } from 'vitest';
import ICAL from 'ical.js';
import {
	MANAGED_EVENT_NOTE,
	caldavTaskFields,
	googleTaskEventPatch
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
			location: 'Office'
		});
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
