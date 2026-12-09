import { createLogger, describeError, elapsed } from './log.js';

const CACHE_MS = 15_000;

const log = createLogger('Cache');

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
		if (entry && entry.expiresAt > Date.now()) {
			log.debug('Hit', { entry: key });
			return entry.value;
		}
		if (entry) {
			if (!entry.refresh) {
				log.debug('Stale; refreshing in background', { entry: key });
				const startedAt = Date.now();
				entry.refresh = fetcher()
					.then((value) => {
						if (generation !== this.generation) return value;
						this.entries.set(key, {
							value,
							expiresAt: Date.now() + CACHE_MS
						});
						log.debug('Refreshed', {
							entry: key,
							duration: elapsed(startedAt)
						});
						return value;
					})
					.catch((error: unknown) => {
						entry.refresh = undefined;
						log.warn('Background refresh failed; serving stale value', {
							entry: key,
							...describeError(error)
						});
						return entry.value;
					});
			}
			return entry.value;
		}
		log.debug('Miss', { entry: key });
		const value = await fetcher();
		if (generation === this.generation)
			this.entries.set(key, { value, expiresAt: Date.now() + CACHE_MS });
		return value;
	}

	invalidate(key?: string): void {
		this.generation += 1;
		log.debug('Invalidated', {
			entry: key ?? 'all',
			entries: this.entries.size
		});
		if (key) this.entries.delete(key);
		else this.entries.clear();
	}
}

export const providerCache = new ShortLivedCache();
