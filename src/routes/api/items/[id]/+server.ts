import type { RequestHandler } from './$types.js';
import {
	deleteItem,
	patchItem
} from '../../../../lib/server/calendar-service.js';
import { errorResponse, HttpError } from '../../../../lib/server/errors.js';
import { serializeCalendarItem } from '../../../../lib/calendar/item.js';
import {
	readJsonBody,
	validatePatch
} from '../../../../lib/server/validation.js';

export const PATCH: RequestHandler = async ({ params, request }) => {
	try {
		const patch = validatePatch(await readJsonBody(request));
		const item = await patchItem(params.id, patch);
		return Response.json(JSON.parse(serializeCalendarItem(item)) as unknown);
	} catch (error) {
		return errorResponse(error);
	}
};

export const DELETE: RequestHandler = async ({ params, request }) => {
	try {
		let etag = request.headers.get('if-match');
		if (!etag && request.body) {
			try {
				const body: unknown = await request.json();
				if (
					typeof body === 'object' &&
					body !== null &&
					'etag' in body &&
					(body.etag === null || typeof body.etag === 'string')
				) {
					etag = body.etag;
				}
			} catch {
				throw new HttpError(400, 'Delete request body must be valid JSON');
			}
		}
		await deleteItem(params.id, etag);
		return new Response(null, { status: 204 });
	} catch (error) {
		return errorResponse(error);
	}
};
