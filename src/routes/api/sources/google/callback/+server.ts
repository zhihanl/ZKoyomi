import type { RequestHandler } from './$types.js';
import { finishGoogleAuthorization } from '#lib/server/google-auth.js';
import { HttpError } from '#lib/server/errors.js';
import { appOrigin } from '#lib/server/settings-origin.js';

export const GET: RequestHandler = async ({ url, cookies }) => {
	let message: string;
	try {
		message = await finishGoogleAuthorization(
			url,
			cookies.get('google_browser')
		);
	} catch (error) {
		message =
			error instanceof HttpError
				? error.message
				: 'Google sign-in failed. Connections are unchanged.';
	}
	cookies.set('google_result', message, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.NODE_ENV === 'production',
		maxAge: 300
	});
	return new Response(null, {
		status: 303,
		headers: { Location: `${appOrigin()}/?settings=sources` }
	});
};
