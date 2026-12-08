import { readable, type Readable } from 'svelte/store';
import { Temporal } from 'temporal-polyfill';

export interface ClockOptions {
	now?: () => Temporal.Instant;
	/** Receives `visibilitychange` events; omitted during SSR. */
	document?: Pick<Document, 'addEventListener' | 'removeEventListener'> & {
		visibilityState?: DocumentVisibilityState;
	};
}

/**
 * A clock that updates at each minute boundary and whenever the page becomes
 * visible again, so overdue status and the current date stay correct after
 * sleep or a backgrounded tab.
 */
export function createClock(
	options: ClockOptions = {}
): Readable<Temporal.Instant> {
	const now = options.now ?? (() => Temporal.Now.instant());
	const target =
		options.document ??
		(typeof document === 'undefined' ? undefined : document);
	return readable(now(), (set) => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const schedule = () => {
			clearTimeout(timer);
			const current = now();
			set(current);
			const intoMinute = current.epochMilliseconds % 60_000;
			timer = setTimeout(schedule, 60_000 - intoMinute);
		};
		const onVisibility = () => {
			if (target?.visibilityState !== 'hidden') schedule();
		};
		schedule();
		target?.addEventListener('visibilitychange', onVisibility);
		return () => {
			clearTimeout(timer);
			target?.removeEventListener('visibilitychange', onVisibility);
		};
	});
}
