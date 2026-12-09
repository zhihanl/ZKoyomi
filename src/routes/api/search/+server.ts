import type { RequestHandler } from './$types.js';
import {
	parseSearchQuery,
	searchItems
} from '../../../lib/server/calendar-service.js';
import { errorResponse } from '../../../lib/server/errors.js';
import { serializeCalendarItem } from '../../../lib/calendar/item.js';

export const GET: RequestHandler = async ({ url }) => {
	try {
		const result = await searchItems(parseSearchQuery(url.searchParams));
		return Response.json({
			items: result.items.map(
				(item) => JSON.parse(serializeCalendarItem(item)) as unknown
			),
			truncated: result.truncated,
			failedCalendars: result.failedCalendars
		});
	} catch (error) {
		return errorResponse(error);
	}
};
