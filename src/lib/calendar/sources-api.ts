import type {
	SourceMetadata,
	SourceSettings
} from '#lib/calendar/source-settings.js';

/** Client helpers for the Sources settings API: requests and response validation. */

export interface SelectionCalendar {
	id: string;
	name: string;
	color: string;
	enabled: boolean;
}

export async function sourcesRequest(
	url: string,
	body?: unknown
): Promise<unknown> {
	const response = await fetch(
		url,
		body === undefined
			? undefined
			: {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(body)
				}
	);
	const result: unknown = await response.json();
	if (!response.ok)
		throw new Error(
			typeof result === 'object' &&
				result !== null &&
				'error' in result &&
				typeof result.error === 'string'
				? result.error
				: `Settings request failed (HTTP ${response.status})`
		);
	return result;
}

/** Validates a settings response; `notice` carries a message from a completed Google sign-in. */
export function parseSourceSettings(value: unknown): {
	settings: SourceSettings;
	notice: string | null;
} {
	if (
		!value ||
		typeof value !== 'object' ||
		!('revision' in value) ||
		typeof value.revision !== 'string' ||
		!('sources' in value) ||
		!Array.isArray(value.sources) ||
		!('googleEnabled' in value) ||
		typeof value.googleEnabled !== 'boolean'
	) {
		throw new Error('Source settings API returned an invalid response');
	}
	const sources: SourceMetadata[] = value.sources.map((entry: unknown) => {
		if (
			!entry ||
			typeof entry !== 'object' ||
			!('id' in entry) ||
			typeof entry.id !== 'string' ||
			!('name' in entry) ||
			typeof entry.name !== 'string' ||
			!('provider' in entry) ||
			(entry.provider !== 'google' && entry.provider !== 'caldav') ||
			!('hasPassword' in entry) ||
			typeof entry.hasPassword !== 'boolean' ||
			!('hasAccessToken' in entry) ||
			typeof entry.hasAccessToken !== 'boolean' ||
			!('hasRefreshToken' in entry) ||
			typeof entry.hasRefreshToken !== 'boolean'
		)
			throw new Error('Connection metadata is invalid');
		return {
			id: entry.id,
			name: entry.name,
			provider: entry.provider,
			url:
				'url' in entry && typeof entry.url === 'string' ? entry.url : undefined,
			username:
				'username' in entry && typeof entry.username === 'string'
					? entry.username
					: undefined,
			authMethod:
				'authMethod' in entry &&
				(entry.authMethod === 'Basic' ||
					entry.authMethod === 'Digest' ||
					entry.authMethod === 'Bearer')
					? entry.authMethod
					: undefined,
			hasPassword: entry.hasPassword,
			hasAccessToken: entry.hasAccessToken,
			hasRefreshToken: entry.hasRefreshToken
		};
	});
	return {
		settings: {
			revision: value.revision,
			sources,
			googleEnabled: value.googleEnabled
		},
		notice:
			'notice' in value && typeof value.notice === 'string'
				? value.notice
				: null
	};
}

export function parseCalendarSelection(result: unknown): {
	revision: string;
	calendars: SelectionCalendar[];
} {
	if (
		!result ||
		typeof result !== 'object' ||
		!('revision' in result) ||
		typeof result.revision !== 'string' ||
		!('calendars' in result) ||
		!Array.isArray(result.calendars) ||
		!result.calendars.every(
			(calendar: unknown) =>
				calendar !== null &&
				typeof calendar === 'object' &&
				'id' in calendar &&
				typeof calendar.id === 'string' &&
				'name' in calendar &&
				typeof calendar.name === 'string' &&
				'color' in calendar &&
				typeof calendar.color === 'string' &&
				'enabled' in calendar &&
				typeof calendar.enabled === 'boolean'
		)
	)
		throw new Error('Calendar discovery returned an invalid response');
	return { revision: result.revision, calendars: result.calendars };
}

/** The Google consent URL from a sign-in start response; anything off accounts.google.com is refused. */
export function parseAuthorizationUrl(result: unknown): URL {
	if (
		!result ||
		typeof result !== 'object' ||
		!('url' in result) ||
		typeof result.url !== 'string'
	)
		throw new Error('Google authorization API returned an invalid response');
	const url = new URL(result.url);
	if (url.origin !== 'https://accounts.google.com')
		throw new Error('Google authorization destination is invalid');
	return url;
}
