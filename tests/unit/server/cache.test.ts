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
	it('does not repopulate an invalidated cache with a late response', async () => {
		const cache = new ShortLivedCache();
		let resolve!: (value: string[]) => void;
		const pending = cache.get(
			'range',
			() =>
				new Promise<string[]>((done) => {
					resolve = done;
				})
		);
		cache.invalidate();
		resolve(['old']);
		await pending;
		const fetcher = vi.fn().mockResolvedValue(['new']);
		expect(await cache.get('range', fetcher)).toEqual(['new']);
		expect(fetcher).toHaveBeenCalledTimes(1);
	});
});
