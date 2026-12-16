import type { RequestHandler } from './$types.js';
import {
	requireSettingsOrigin,
	settingsBody
} from '#lib/server/settings-origin.js';
import {
	sourceRepository,
	mergeSourceDraft,
	parseSourceDraft
} from '#lib/server/source-repository.js';
import { testCaldavConnection } from '#lib/server/providers/caldav/index.js';
import { HttpError, errorResponse } from '#lib/server/errors.js';

export const POST: RequestHandler = async ({ request }) => {
	try {
		requireSettingsOrigin(request);
		const body = await settingsBody(request);
		if (
			!body ||
			typeof body !== 'object' ||
			!('revision' in body) ||
			typeof body.revision !== 'string' ||
			!('draft' in body)
		)
			throw new HttpError(400, 'CalDAV configuration is required');
		const draft = parseSourceDraft(body.draft);
		if (draft.provider !== 'caldav')
			throw new HttpError(400, 'CalDAV configuration is required');
		const snapshot = await sourceRepository.read();
		if (snapshot.revision !== body.revision)
			throw new HttpError(
				409,
				'Source configuration changed. Reload Sources and retry.',
				true
			);
		const existing = snapshot.sources.find((source) => source.id === draft.id);
		if (draft.id && !existing) throw new HttpError(404, 'Connection not found');
		await testCaldavConnection(mergeSourceDraft(draft, existing));
		return Response.json({ ok: true });
	} catch (error) {
		return errorResponse(error);
	}
};
