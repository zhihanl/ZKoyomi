import { describe, expect, it } from 'vitest';
import { errorResponse, providerHttpError } from '#lib/server/errors.js';
import {
	validateDraft,
	validatePatch,
	validateDelete
} from '#lib/server/validation.js';

describe('write request validation and provider errors', () => {
	it('accepts structured recurrence and rejects invalid weekdays, positions and end conditions', () => {
		const recurrenceRule = {
			frequency: 'weekly',
			interval: 2,
			byDay: ['MO', 'WE', 'FR'],
			count: 10
		};
		expect(
			validatePatch({ scope: 'series', etag: null, recurrenceRule })
				.recurrenceRule
		).toEqual(recurrenceRule);
		for (const rule of [
			{ frequency: 'weekly', byDay: [] },
			{ frequency: 'weekly', byDay: ['MO', 'MO'] },
			{ frequency: 'weekly', byDay: ['MON'] },
			{ frequency: 'monthly', byDay: ['MO'], bySetPos: 0 },
			{ frequency: 'weekly', count: 0 },
			{ frequency: 'weekly', count: 3, until: '2026-12-31' },
			{ frequency: 'weekly', until: '2026-02-30' }
		])
			expect(() =>
				validatePatch({ scope: 'series', etag: null, recurrenceRule: rule })
			).toThrow();
	});
	it('validates recurrence scope, confirmation versions, and deletion scopes', () => {
		expect(() =>
			validatePatch({
				scope: 'occurrence',
				etag: '"v1"',
				recurrenceRule: { frequency: 'weekly' }
			})
		).toThrow('series');
		expect(() =>
			validatePatch({
				scope: 'series',
				etag: null,
				confirmRecurrenceChange: true
			})
		).toThrow('etag');
		expect(() =>
			validatePatch({
				scope: 'series',
				etag: '"v1"',
				recurrenceRule: { frequency: 'daily', interval: 0 }
			})
		).toThrow('positive integer');
		expect(() =>
			validateDraft({
				calendarId: 'cal',
				title: 'Repeat',
				kind: 'task',
				recurrenceRule: { frequency: 'daily' }
			})
		).toThrow('start schedule');
		expect(
			validateDelete({ scope: 'future', etag: '"v1"', seriesEtag: '"master"' })
		).toEqual({ scope: 'future', etag: '"v1"', seriesEtag: '"master"' });
		expect(() => validateDelete({ scope: 'unknown' })).toThrow('scope');
	});
	it('rejects invalid patches and accepts a valid Temporal range', () => {
		expect(() =>
			validatePatch({ scope: 'series', etag: null, start: 'not-a-date' })
		).toThrow();
		expect(() =>
			validatePatch({
				scope: 'series',
				etag: null,
				start: '2026-12-07T09:00:00Z[UTC]',
				end: '2026-12-07T08:00:00Z[UTC]'
			})
		).toThrow('end must be after start');
		const validPatch = validatePatch({
			scope: 'occurrence',
			etag: '"v1"',
			calendarId: 'target-calendar',
			start: '2026-12-07T09:00:00Z[UTC]',
			end: '2026-12-07T10:00:00Z[UTC]'
		});
		expect(validPatch.scope).toBe('occurrence');
		expect(validPatch.calendarId).toBe('target-calendar');
	});

	it('validates creation drafts and rejects unsupported all-day transitions', () => {
		expect(
			validateDraft({
				calendarId: 'cal',
				title: 'New',
				kind: 'event',
				start: '2026-12-07',
				end: '2026-12-08'
			}).allDay
		).toBe(true);
		expect(() =>
			validatePatch({
				scope: 'series',
				etag: null,
				allDay: true,
				start: '2026-12-07T09:00:00Z[UTC]'
			})
		).toThrow('allDay must match');
	});

	it('accepts explicit text-field clears and rejects invalid text payloads', () => {
		expect(
			validatePatch({
				scope: 'series',
				etag: null,
				location: null,
				description: 'Agenda'
			})
		).toMatchObject({ location: null, description: 'Agenda' });
		expect(() =>
			validatePatch({ scope: 'series', etag: null, location: 42 })
		).toThrow('location must be a string');
		expect(() =>
			validatePatch({
				scope: 'series',
				etag: null,
				reminders: [{ method: 'popup' }]
			})
		).toThrow('Reminder');
		expect(() =>
			validateDraft({
				calendarId: 'cal',
				title: 'New',
				kind: 'event',
				start: '2026-12-07T09:00:00Z[UTC]',
				end: '2026-12-07T10:00:00Z[UTC]',
				description: 'x'.repeat(20_001)
			})
		).toThrow('description must be a string');
	});

	it('accepts a standalone invitation response and rejects combined or unknown ones', () => {
		expect(
			validatePatch({
				scope: 'occurrence',
				etag: '"v1"',
				seriesEtag: '"m1"',
				responseStatus: 'tentative'
			})
		).toEqual({
			scope: 'occurrence',
			etag: '"v1"',
			seriesEtag: '"m1"',
			responseStatus: 'tentative'
		});
		expect(() =>
			validatePatch({ scope: 'series', etag: null, responseStatus: 'maybe' })
		).toThrow('responseStatus must be');
		expect(() =>
			validatePatch({
				scope: 'series',
				etag: null,
				responseStatus: 'accepted',
				title: 'Renamed'
			})
		).toThrow('cannot be combined');
	});

	it('validates time zones and preserves all-day date patch types', () => {
		expect(
			validatePatch({
				scope: 'series',
				etag: '"v1"',
				timeZone: 'America/New_York',
				start: '2026-03-08',
				end: '2026-03-09',
				allDay: true
			})
		).toMatchObject({
			timeZone: 'America/New_York',
			start: '2026-03-08',
			end: '2026-03-09',
			allDay: true
		});
		expect(() =>
			validatePatch({
				scope: 'series',
				etag: null,
				timeZone: 'Not/AZone'
			})
		).toThrow('valid IANA time zone');
	});

	it('validates event-only availability and visibility values', () => {
		expect(
			validatePatch({
				scope: 'series',
				etag: null,
				availability: 'free',
				visibility: 'private'
			})
		).toMatchObject({ availability: 'free', visibility: 'private' });
		expect(() =>
			validatePatch({
				scope: 'series',
				etag: null,
				availability: 'sometimes'
			})
		).toThrow('availability');
		expect(() =>
			validatePatch({
				scope: 'series',
				etag: null,
				visibility: 'unlisted'
			})
		).toThrow('visibility');
		expect(() =>
			validateDraft({
				calendarId: 'cal',
				title: 'Task',
				kind: 'task',
				start: '2026-12-07T09:00:00Z[UTC]',
				end: '2026-12-07T10:00:00Z[UTC]',
				availability: 'free'
			})
		).toThrow('only supported for events');
	});

	it('accepts undated task drafts and paired date clears', () => {
		const draft = validateDraft({
			calendarId: 'cal',
			title: 'Someday',
			kind: 'task'
		});
		expect(draft.start).toBeNull();
		expect(draft.end).toBeNull();
		expect(() =>
			validateDraft({ calendarId: 'cal', title: 'Event', kind: 'event' })
		).toThrow();
		expect(() =>
			validateDraft({
				calendarId: 'cal',
				title: 'Half',
				kind: 'task',
				start: '2026-12-07T09:00:00Z[UTC]'
			})
		).toThrow('Task drafts need both start and end, or neither');
		expect(
			validatePatch({ scope: 'series', etag: null, start: null, end: null })
				.start
		).toBeNull();
		expect(() =>
			validatePatch({ scope: 'series', etag: null, start: null })
		).toThrow();
		expect(() =>
			validatePatch({
				scope: 'series',
				etag: null,
				start: null,
				end: null,
				allDay: true
			})
		).toThrow();
	});

	it('maps only precondition failures to explicit conflicts', async () => {
		const conflict = errorResponse(providerHttpError(412));
		expect(conflict.status).toBe(409);
		expect(await conflict.json()).toEqual({
			error: 'Item changed on provider',
			conflict: true
		});
		const failure = errorResponse(providerHttpError(500));
		expect(failure.status).toBe(502);
		expect(await failure.json()).toEqual({ error: 'Provider request failed' });
	});
});
