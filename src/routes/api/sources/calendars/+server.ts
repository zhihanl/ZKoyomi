import type { RequestHandler } from './$types.js';
import { getSourceCalendars } from '#lib/server/calendar-service.js';
import { errorResponse, HttpError } from '#lib/server/errors.js';
import { getSourceGeneration } from '#lib/server/sources.js';
import { sourceRepository } from '#lib/server/source-repository.js';

export const GET: RequestHandler = async ({ url }) => {
	try {
		const sourceId = url.searchParams.get('sourceId');
		if (!sourceId) throw new HttpError(400, 'Connection ID is required');
		const generation = getSourceGeneration();
		const calendars = await getSourceCalendars(sourceId);
		const { revision } = await sourceRepository.read();
		if (generation !== getSourceGeneration())
			throw new HttpError(
				409,
				'Connections changed while loading calendars. Refresh and retry.',
				true
			);
		return Response.json(
			{ calendars, revision },
			{ headers: { 'Cache-Control': 'no-store' } }
		);
	} catch (error) {
		return errorResponse(error);
	}
};
