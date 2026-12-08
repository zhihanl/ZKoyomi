import { HttpError } from './errors.js';

export function appOrigin(): string {
	const configured =
		process.env.ORIGIN ??
		(process.env.NODE_ENV !== 'production' ? 'http://localhost:5173' : '');
	let url: URL;
	try {
		url = new URL(configured);
	} catch {
		throw new HttpError(
			503,
			'Configure the public ORIGIN before managing sources'
		);
	}
	if (
		!['http:', 'https:'].includes(url.protocol) ||
		url.username ||
		url.password ||
		url.pathname !== '/' ||
		url.search ||
		url.hash ||
		(process.env.NODE_ENV === 'production' && url.protocol !== 'https:')
	) {
		throw new HttpError(
			503,
			'ORIGIN must be an HTTPS app origin in production'
		);
	}
	return url.origin;
}

export function requireSettingsOrigin(request: Request): void {
	const origin = request.headers.get('origin');
	const developmentLoopback =
		process.env.NODE_ENV !== 'production' &&
		process.env.ORIGIN === undefined &&
		origin === 'http://127.0.0.1:5173';
	if (origin !== appOrigin() && !developmentLoopback)
		throw new HttpError(403, 'Cross-origin settings requests are not allowed');
}

export async function settingsBody(request: Request): Promise<unknown> {
	try {
		return await request.json();
	} catch {
		throw new HttpError(400, 'Settings request must contain valid JSON');
	}
}
