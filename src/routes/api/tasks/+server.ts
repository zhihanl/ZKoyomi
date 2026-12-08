import type { RequestHandler } from './$types.js';
import { getTasks } from '../../../lib/server/calendar-service.js';
import { errorResponse } from '../../../lib/server/errors.js';
import { serializeCalendarItem } from '../../../lib/calendar/item.js';

export const GET: RequestHandler = async () => {
	try {
		const items = await getTasks();
		return Response.json(
			items.map((item) => JSON.parse(serializeCalendarItem(item)) as unknown)
		);
	} catch (error) {
		return errorResponse(error);
	}
};
