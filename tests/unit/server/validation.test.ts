import { describe, expect, it } from 'vitest';
import { errorResponse, providerHttpError } from '#lib/server/errors.js';
import { validateDraft, validatePatch } from '#lib/server/validation.js';

describe('write request validation and provider errors', () => {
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
