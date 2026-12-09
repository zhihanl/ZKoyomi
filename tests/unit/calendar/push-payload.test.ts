import { describe, expect, it } from 'vitest';
import {
	notificationTarget,
	parseReminderPayload
} from '#lib/calendar/push-payload.js';

describe('reminder push payload', () => {
	it('normalizes server payloads and falls back safely', () => {
		expect(
			parseReminderPayload({
				title: 'Standup',
				body: 'Fri, Dec 12, 8:30 AM · Work',
				url: '/?date=2026-12-12',
				tag: 'key'
			})
		).toEqual({
			title: 'Standup',
			body: 'Fri, Dec 12, 8:30 AM · Work',
			url: '/?date=2026-12-12',
			tag: 'key'
		});
		expect(parseReminderPayload('garbage')).toEqual({
			title: 'Reminder',
			body: '',
			url: '/',
			tag: 'Reminder|/'
		});
		expect(
			parseReminderPayload({ title: ' ', url: 'https://evil.test/' }).url
		).toBe('/');
	});

	it('confines notification targets to the app origin', () => {
		expect(notificationTarget('/?date=2026-12-12', 'https://cal.example')).toBe(
			'https://cal.example/?date=2026-12-12'
		);
		expect(
			notificationTarget('https://evil.test/x', 'https://cal.example')
		).toBe('https://cal.example/');
		expect(notificationTarget('http://[invalid', 'https://cal.example')).toBe(
			'https://cal.example/'
		);
	});
});
