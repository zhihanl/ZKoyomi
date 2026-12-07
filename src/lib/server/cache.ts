const CACHE_MS = 15_000;

interface CacheEntry<T> {
	value: T;
	expiresAt: number;
	refresh?: Promise<T>;
}

export class ShortLivedCache {
	private readonly entries = new Map<string, CacheEntry<unknown>>();
	private generation = 0;

	async get<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
		const generation = this.generation;
		const entry = this.entries.get(key) as CacheEntry<T> | undefined;
		if (entry && entry.expiresAt > Date.now()) return entry.value;
		if (entry) {
			if (!entry.refresh) {
				entry.refresh = fetcher()
					.then((value) => {
						if (generation !== this.generation) return value;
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
		if (generation === this.generation)
			this.entries.set(key, { value, expiresAt: Date.now() + CACHE_MS });
		return value;
	}

	invalidate(key?: string): void {
		this.generation += 1;
		if (key) this.entries.delete(key);
		else this.entries.clear();
	}
}

export const providerCache = new ShortLivedCache();
