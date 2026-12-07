import type { RequestHandler } from './$types.js';
import { getCalendarList } from '../../../lib/server/calendar-service.js';
import { errorResponse } from '../../../lib/server/errors.js';

export const GET: RequestHandler = async () => {
	try {
		return Response.json(await getCalendarList());
	} catch (error) {
		return errorResponse(error);
	}
};
