import { DAVClient } from 'tsdav';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testCaldavConnection } from '#lib/server/providers/caldav.js';

afterEach(() => vi.restoreAllMocks());
describe('CalDAV draft testing', () => {
	it('bounds discovery and redacts authentication failures', async () => {
		const login = vi
			.spyOn(DAVClient.prototype, 'login')
			.mockRejectedValue(
				new Error('Authentication failed for private-password')
			);
		await expect(
			testCaldavConnection({
				id: 'draft',
				provider: 'caldav',
				name: 'Draft',
				url: 'https://calendar.example/',
				password: 'private-password'
			})
		).rejects.toThrow(
			'CalDAV connection test failed. Check the URL, authentication, and server availability.'
		);
		expect(login).toHaveBeenCalledTimes(1);
	});
});
