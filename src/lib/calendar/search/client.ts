import type { CalendarItem } from '../types.js';
import {
	parseItems,
	responseErrorMessage,
	type FetchLike
} from '../client-store.js';

export interface SearchResponse {
	items: CalendarItem[];
	truncated: boolean;
	failedCalendars: string[];
}

/** Fetches title matches from `/api/search`. */
export async function requestSearch(
	fetcher: FetchLike,
	query: string,
	signal?: AbortSignal
): Promise<SearchResponse> {
	const params = new URLSearchParams({ q: query });
	const response = await fetcher(`/api/search?${params}`, { signal });
	let payload: unknown;
	try {
		payload = await response.json();
	} catch (error) {
		throw new Error('Search API returned invalid JSON', { cause: error });
	}
	if (!response.ok)
		throw new Error(
			responseErrorMessage(payload, response.status, 'Could not search')
		);
	if (typeof payload !== 'object' || payload === null || !('items' in payload))
		throw new TypeError('Search API response must contain items');
	const body = payload as {
		items: unknown;
		truncated?: unknown;
		failedCalendars?: unknown;
	};
	return {
		items: parseItems(body.items),
		truncated: body.truncated === true,
		failedCalendars: Array.isArray(body.failedCalendars)
			? body.failedCalendars.filter(
					(name): name is string => typeof name === 'string'
				)
			: []
	};
}

/** Replaces a result after a completion change, including identity changes. */
export function replaceSearchResult(
	results: readonly CalendarItem[],
	originalId: string,
	saved: CalendarItem
): CalendarItem[] {
	return results.map((item) => (item.id === originalId ? saved : item));
}
