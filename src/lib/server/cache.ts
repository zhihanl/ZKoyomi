const CACHE_MS = 15_000;

interface CacheEntry<T> {
	value: T;
	expiresAt: number;
	refresh?: Promise<T>;
}

export class ShortLivedCache {
	private readonly entries = new Map<string, CacheEntry<unknown>>();

	async get<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
		const entry = this.entries.get(key) as CacheEntry<T> | undefined;
		if (entry && entry.expiresAt > Date.now()) return entry.value;
		if (entry) {
			if (!entry.refresh) {
				entry.refresh = fetcher()
					.then((value) => {
						this.entries.set(key, {
							value,
							expiresAt: Date.now() + CACHE_MS
						});
						return value;
					})
					.catch(() => {
						entry.refresh = undefined;
						return entry.value;
					});
			}
			return entry.value;
		}
		const value = await fetcher();
		this.entries.set(key, { value, expiresAt: Date.now() + CACHE_MS });
		return value;
	}

	invalidate(key?: string): void {
		if (key) this.entries.delete(key);
		else this.entries.clear();
	}
}

export const providerCache = new ShortLivedCache();
