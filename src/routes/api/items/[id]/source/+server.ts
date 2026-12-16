import type { RequestHandler } from './$types.js';
import { getItemSource } from '../../../../../lib/server/calendar-service.js';
import { errorResponse } from '../../../../../lib/server/errors.js';

export const GET: RequestHandler = async ({ params }) => {
	try {
		return Response.json(await getItemSource(params.id), {
			headers: { 'cache-control': 'no-store' }
		});
	} catch (error) {
		return errorResponse(error);
	}
};
