import type { RequestHandler } from './$types.js';
import { errorResponse, HttpError } from '#lib/server/errors.js';
import { sendTestNotification } from '#lib/server/push/index.js';
import {
	requireSettingsOrigin,
	settingsBody
} from '#lib/server/settings-origin.js';

/** Sends a sample reminder to one registered device so the user can confirm delivery. */
export const POST: RequestHandler = async ({ request }) => {
	try {
		requireSettingsOrigin(request);
		const body = await settingsBody(request);
		if (
			!body ||
			typeof body !== 'object' ||
			typeof (body as { endpoint?: unknown }).endpoint !== 'string'
		)
			throw new HttpError(400, 'Notification endpoint is required');
		await sendTestNotification((body as { endpoint: string }).endpoint);
		return Response.json(
			{ sent: true },
			{ headers: { 'Cache-Control': 'no-store' } }
		);
	} catch (error) {
		return errorResponse(error);
	}
};
