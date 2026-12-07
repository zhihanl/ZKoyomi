export class HttpError extends Error {
	constructor(
		public readonly status: number,
		message: string,
		public readonly conflict = false
	) {
		super(message);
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
	return Response.json(
		known?.conflict ? { error: message, conflict: true } : { error: message },
		{ status }
	);
}
