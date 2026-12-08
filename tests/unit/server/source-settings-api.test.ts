import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../../../src/routes/api/sources/+server.js';
import { GET } from '../../../src/routes/api/sources/calendars/+server.js';
import { sourceRepository } from '#lib/server/source-repository.js';
import * as calendarService from '#lib/server/calendar-service.js';
import { HttpError } from '#lib/server/errors.js';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe('source calendar settings API', () => {
	it('returns discovery errors rather than an empty selection', async () => {
		vi.spyOn(calendarService, 'getSourceCalendars').mockRejectedValue(
			new HttpError(502, 'Discovery failed')
		);
		const response = await GET({
			url: new URL('http://localhost/api/sources/calendars?sourceId=one')
		} as Parameters<typeof GET>[0]);
		expect(response.status).toBe(502);
		expect(await response.json()).toMatchObject({ error: 'Discovery failed' });
	});

	it('validates and saves a revisioned selection', async () => {
		vi.stubEnv('NODE_ENV', 'development');
		vi.stubEnv('ORIGIN', undefined);
		const save = vi
			.spyOn(sourceRepository, 'setCalendarSelection')
			.mockResolvedValue({ sources: [], revision: 'two' });
		vi.spyOn(sourceRepository, 'read').mockResolvedValue({
			sources: [],
			revision: 'two'
		});
		const post = (body: unknown, origin = 'http://127.0.0.1:5173') =>
			POST({
				request: new Request('http://127.0.0.1:5173/api/sources', {
					method: 'POST',
					headers: { Origin: origin },
					body: JSON.stringify(body)
				})
			} as Parameters<typeof POST>[0]);
		const selection = {
			sourceId: 'one',
			calendars: [{ id: 'caldav:one:YWJj', enabled: false }]
		};
		expect(
			(await post({ revision: 'one', calendarSelection: selection })).status
		).toBe(200);
		expect(save).toHaveBeenCalledWith('one', 'one', selection.calendars);
		expect(
			(
				await post(
					{ revision: 'one', calendarSelection: selection },
					'http://attacker.example'
				)
			).status
		).toBe(403);
		expect(save).toHaveBeenCalledTimes(1);
		expect(
			(
				await post({
					revision: 'one',
					calendarSelection: { sourceId: 'one', calendars: [null] }
				})
			).status
		).toBe(400);
	});
});
