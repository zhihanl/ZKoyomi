import type { RequestHandler } from './$types.js';
import { errorResponse, HttpError } from '#lib/server/errors.js';
import {
	requireSettingsOrigin,
	settingsBody
} from '#lib/server/settings-origin.js';
import {
	safeSource,
	sourceRepository,
	parseSourceDraft
} from '#lib/server/source-repository.js';
import { googleEnabled } from '#lib/server/google-auth.js';

export const GET: RequestHandler = async ({ cookies }) => {
	try {
		const { sources, revision } = await sourceRepository.read();
		const notice = cookies.get('google_result');
		if (notice) cookies.delete('google_result', { path: '/' });
		return Response.json(
			{
				sources: sources.map(safeSource),
				revision,
				googleEnabled: googleEnabled(),
				notice
			},
			{ headers: { 'Cache-Control': 'no-store' } }
		);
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
			typeof body.revision !== 'string'
		)
			throw new HttpError(400, 'Configuration revision is required');
		if ('removeId' in body && typeof body.removeId === 'string')
			await sourceRepository.remove(body.revision, body.removeId);
		else if ('draft' in body)
			await sourceRepository.save(body.revision, parseSourceDraft(body.draft));
		else throw new HttpError(400, 'Connection configuration is required');
		const { sources, revision } = await sourceRepository.read();
		return Response.json({
			sources: sources.map(safeSource),
			revision,
			googleEnabled: googleEnabled()
		});
	} catch (error) {
		return errorResponse(error);
	}
};
