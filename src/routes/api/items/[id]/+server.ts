import type { RequestHandler } from './$types.js';
import {
	deleteItem,
	patchItem
} from '../../../../lib/server/calendar-service.js';
import { errorResponse } from '../../../../lib/server/errors.js';
import { serializeCalendarItem } from '../../../../lib/calendar/item.js';
import {
	readJsonBody,
	validatePatch,
	validateDelete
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
		const options = request.body
			? validateDelete(await readJsonBody(request))
			: {};
		const etag = request.headers.get('if-match') ?? options.etag;
		await deleteItem(params.id, etag, options);
		return new Response(null, { status: 204 });
	} catch (error) {
		return errorResponse(error);
	}
};
