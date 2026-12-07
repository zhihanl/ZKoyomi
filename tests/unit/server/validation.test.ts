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
