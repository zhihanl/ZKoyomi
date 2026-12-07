import { describe, expect, it, vi } from 'vitest';
import { ShortLivedCache } from '#lib/server/cache.js';

describe('short-lived provider cache', () => {
	it('avoids a second provider call within the cache window', async () => {
		const cache = new ShortLivedCache();
		const providerFetch = vi.fn().mockResolvedValue(['cached']);
		expect(await cache.get('range', providerFetch)).toEqual(['cached']);
		expect(await cache.get('range', providerFetch)).toEqual(['cached']);
		expect(providerFetch).toHaveBeenCalledTimes(1);
	});
});
