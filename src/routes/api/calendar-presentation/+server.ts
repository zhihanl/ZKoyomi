import type { RequestHandler } from './$types.js';
import {
	parsePresentationMutation,
	validateCalendarIds
} from '#lib/calendar/presentation.js';
import { presentationRepository } from '#lib/server/presentation-repository.js';
import { errorResponse, HttpError } from '#lib/server/errors.js';
import {
	requireSettingsOrigin,
	settingsBody
} from '#lib/server/settings-origin.js';

export const GET: RequestHandler = async () => {
	try {
		return Response.json(await presentationRepository.read(), {
			headers: { 'Cache-Control': 'no-store' }
		});
	} catch (error) {
		return errorResponse(error);
	}
};
export const POST: RequestHandler = async ({ request }) => {
	try {
		requireSettingsOrigin(request);
		const body = await settingsBody(request);
		if (
			!body ||
			typeof body !== 'object' ||
			!('revision' in body) ||
			typeof body.revision !== 'string' ||
			!('mutation' in body) ||
			!('calendarIds' in body)
		)
			throw new HttpError(
				400,
				'Sidebar revision, action, and calendar IDs are required'
			);
		let mutation;
		let calendarIds;
		try {
			mutation = parsePresentationMutation(body.mutation);
			calendarIds = validateCalendarIds(body.calendarIds);
		} catch (error) {
			throw new HttpError(
				400,
				error instanceof Error ? error.message : 'Invalid sidebar change'
			);
		}
		return Response.json(
			await presentationRepository.mutate(body.revision, mutation, calendarIds)
		);
	} catch (error) {
		return errorResponse(error);
	}
};
