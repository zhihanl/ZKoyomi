import type { RequestHandler } from './$types.js';
import { errorResponse } from '#lib/server/errors.js';
import { vapidKeyRepository } from '#lib/server/push/keys.js';
import { appOrigin } from '#lib/server/settings-origin.js';

/** The public VAPID key browsers subscribe with; never exposes the private key. */
export const GET: RequestHandler = async () => {
	try {
		// Rejects misconfigured or non-HTTPS production origins before issuing keys.
		appOrigin();
		const keys = await vapidKeyRepository.load();
		return Response.json(
			{ publicKey: keys.publicKey },
			{ headers: { 'Cache-Control': 'no-store' } }
		);
	} catch (error) {
		return errorResponse(error);
	}
};
