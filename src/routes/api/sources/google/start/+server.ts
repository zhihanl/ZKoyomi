import { randomBytes } from 'node:crypto';
import type { RequestHandler } from './$types.js';
import { beginGoogleAuthorization } from '#lib/server/google-auth.js';
import {
	requireSettingsOrigin,
	settingsBody
} from '#lib/server/settings-origin.js';
import { errorResponse, HttpError } from '#lib/server/errors.js';

export const POST: RequestHandler = async ({ request, cookies }) => {
	try {
		requireSettingsOrigin(request);
		const body = await settingsBody(request);
		if (
			!body ||
			typeof body !== 'object' ||
			!('revision' in body) ||
			typeof body.revision !== 'string'
		)
			throw new HttpError(400, 'Configuration revision is required');
		const sourceId = 'sourceId' in body ? body.sourceId : undefined;
		if (sourceId !== undefined && typeof sourceId !== 'string')
			throw new HttpError(400, 'Connection ID is invalid');
		const browser =
			cookies.get('google_browser') ?? randomBytes(32).toString('base64url');
		const url = await beginGoogleAuthorization(
			browser,
			body.revision,
			sourceId
		);
		cookies.set('google_browser', browser, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: process.env.NODE_ENV === 'production',
			maxAge: 600
		});
		return Response.json({ url });
	} catch (error) {
		return errorResponse(error);
	}
};
