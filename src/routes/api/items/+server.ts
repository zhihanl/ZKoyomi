import type { RequestHandler } from './$types.js';
import { createItem, getItems } from '../../../lib/server/calendar-service.js';
import { errorResponse } from '../../../lib/server/errors.js';
import { serializeCalendarItem } from '../../../lib/calendar/item.js';
import { readJsonBody, validateDraft } from '../../../lib/server/validation.js';

export const GET: RequestHandler = async ({ url }) => {
	const from = url.searchParams.get('from');
	const to = url.searchParams.get('to');
	if (!from || !to) {
		return Response.json(
			{ error: 'Query parameters "from" and "to" are required' },
			{ status: 400 }
		);
	}
	try {
		const items = await getItems(from, to);
		return Response.json(
			items.map((item) => JSON.parse(serializeCalendarItem(item)) as unknown)
		);
	} catch (error) {
		return errorResponse(error);
	}
};

export const POST: RequestHandler = async ({ request }) => {
	try {
		const draft = validateDraft(await readJsonBody(request));
		const item = await createItem(draft.calendarId, draft);
		return Response.json(JSON.parse(serializeCalendarItem(item)) as unknown, {
			status: 201
		});
	} catch (error) {
		return errorResponse(error);
	}
};
