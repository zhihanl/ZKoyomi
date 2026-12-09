import { createLogger, describeError } from './log.js';

const log = createLogger('API');

export class HttpError extends Error {
	constructor(
		public readonly status: number,
		message: string,
		public readonly conflict = false
	) {
		super(message);
	}
}

export class RecurrenceConfirmationError extends HttpError {
	constructor(public readonly affectedOccurrences: string[]) {
		super(
			409,
			'Changing this repeat will remove occurrence exceptions or completion history. Confirm the affected dates before saving.'
		);
	}
}

export function providerHttpError(
	status: number,
	message = 'Provider request failed'
): HttpError {
	if (status === 412)
		return new HttpError(409, 'Item changed on provider', true);
	return new HttpError(502, message);
}

export function errorResponse(error: unknown): Response {
	const known = error instanceof HttpError ? error : null;
	const status = known?.status ?? 502;
	const message = known?.message ?? 'Calendar provider request failed';
	if (!known) {
		// Unexpected errors would otherwise vanish behind the generic 502.
		log.error(
			'Unexpected error while handling a request',
			describeError(error)
		);
		if (error instanceof Error && error.stack) console.error(error.stack);
	} else if (status >= 500) {
		log.error('Request failed', { status, error: message });
	} else {
		log.debug('Request rejected', {
			status,
			error: message,
			conflict: known.conflict || undefined
		});
	}
	return Response.json(
		{
			error: message,
			...(known?.conflict ? { conflict: true } : {}),
			...(error instanceof RecurrenceConfirmationError
				? { affectedOccurrences: error.affectedOccurrences }
				: {})
		},
		{ status }
	);
}
