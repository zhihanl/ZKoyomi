import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createLogger, describeError } from './log.js';

export interface ServerSource {
	id: string;
	provider: 'google' | 'caldav';
	name: string;
	url?: string;
	username?: string;
	password?: string;
	authMethod?: 'Basic' | 'Digest' | 'Bearer';
	accessToken?: string;
	refreshToken?: string;
	clientId?: string;
	clientSecret?: string;
	tokenExpiry?: number;
	displayTimeZone?: string;
	disabledCalendarIds?: string[];
	calendars?: {
		name: string;
		url: string;
		components?: ('VEVENT' | 'VTODO')[];
		color?: string;
		readOnly?: boolean;
	}[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateSources(value: unknown): ServerSource[] {
	if (!Array.isArray(value)) {
		throw new TypeError('Source configuration must be an array');
	}
	const ids = new Set<string>();
	return value.map((entry, index) => {
		if (!isRecord(entry)) {
			throw new TypeError(`Source ${index} must be an object`);
		}
		const { id, provider, name } = entry;
		if (typeof id !== 'string' || id.trim() === '' || ids.has(id)) {
			throw new TypeError(`Source ${index} must have a unique non-empty id`);
		}
		if (provider !== 'google' && provider !== 'caldav') {
			throw new TypeError(`Source ${id} has an unsupported provider`);
		}
		if (typeof name !== 'string' || name.trim() === '') {
			throw new TypeError(`Source ${id} must have a non-empty name`);
		}
		ids.add(id);
		const source: ServerSource = { id, provider, name };
		for (const key of [
			'url',
			'username',
			'password',
			'accessToken',
			'refreshToken',
			'clientId',
			'clientSecret',
			'displayTimeZone'
		] as const) {
			const field = entry[key];
			if (field !== undefined) {
				if (typeof field !== 'string') {
					throw new TypeError(`Source ${id}.${key} must be a string`);
				}
				if (entry.disabledCalendarIds !== undefined) {
					const prefix = `${provider}:${id}:`;
					if (
						!Array.isArray(entry.disabledCalendarIds) ||
						entry.disabledCalendarIds.some(
							(calendarId) =>
								typeof calendarId !== 'string' ||
								!calendarId.startsWith(prefix) ||
								!/^[A-Za-z0-9_-]+$/.test(calendarId.slice(prefix.length))
						) ||
						new Set(entry.disabledCalendarIds).size !==
							entry.disabledCalendarIds.length
					) {
						throw new TypeError(`Source ${id}.disabledCalendarIds is invalid`);
					}
					source.disabledCalendarIds = entry.disabledCalendarIds;
				}
				source[key] = field;
			}
		}
		if (entry.calendars !== undefined) {
			if (!Array.isArray(entry.calendars)) {
				throw new TypeError(`Source ${id}.calendars must be an array`);
			}
			source.calendars = entry.calendars.map((calendar, calendarIndex) => {
				if (
					!isRecord(calendar) ||
					typeof calendar.name !== 'string' ||
					typeof calendar.url !== 'string'
				) {
					throw new TypeError(
						`Source ${id}.calendars[${calendarIndex}] is invalid`
					);
				}
				const components = calendar.components;
				if (
					components !== undefined &&
					(!Array.isArray(components) ||
						components.some(
							(component) => component !== 'VEVENT' && component !== 'VTODO'
						))
				) {
					throw new TypeError(
						`Source ${id}.calendars[${calendarIndex}].components is invalid`
					);
				}
				if (
					calendar.color !== undefined &&
					(typeof calendar.color !== 'string' ||
						!/^#[\da-f]{6}$/i.test(calendar.color))
				) {
					throw new TypeError(
						`Source ${id}.calendars[${calendarIndex}].color is invalid`
					);
				}
				if (
					calendar.readOnly !== undefined &&
					typeof calendar.readOnly !== 'boolean'
				) {
					throw new TypeError(
						`Source ${id}.calendars[${calendarIndex}].readOnly must be boolean`
					);
				}
				return {
					name: calendar.name,
					url: calendar.url,
					components: components as ('VEVENT' | 'VTODO')[] | undefined,
					color: calendar.color as string | undefined,
					readOnly: calendar.readOnly as boolean | undefined
				};
			});
		}
		if (entry.tokenExpiry !== undefined) {
			if (
				typeof entry.tokenExpiry !== 'number' ||
				!Number.isFinite(entry.tokenExpiry)
			)
				throw new TypeError(`Source ${id}.tokenExpiry is invalid`);
			source.tokenExpiry = entry.tokenExpiry;
		}
		if (entry.authMethod !== undefined) {
			if (
				entry.authMethod !== 'Basic' &&
				entry.authMethod !== 'Digest' &&
				entry.authMethod !== 'Bearer'
			) {
				throw new TypeError(`Source ${id}.authMethod is invalid`);
			}
			source.authMethod = entry.authMethod;
		}
		if (provider === 'caldav' && !source.url) {
			throw new TypeError(`CalDAV source ${id} must include url`);
		}
		if (provider === 'caldav' && source.url) {
			try {
				const parsedUrl = new URL(source.url);
				if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
					throw new Error('Unsupported protocol');
				}
			} catch {
				throw new TypeError(
					`CalDAV source ${id}.url must be an absolute HTTP(S) URL`
				);
			}
		}
		if (provider === 'google' && !source.accessToken && !source.refreshToken) {
			throw new TypeError(
				`Google source ${id} must include an accessToken or refreshToken`
			);
		}
		return source;
	});
}

export async function loadSources(
	file = resolve(process.cwd(), 'data/sources.json')
): Promise<ServerSource[]> {
	let contents: string;
	try {
		contents = await readFile(file, 'utf8');
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
			if (
				file === resolve(process.cwd(), 'data/sources.json') &&
				process.env.CALDAV_URL
			) {
				return validateSources([
					{
						id: 'radicale-dev',
						provider: 'caldav',
						name: 'Radicale development',
						url: process.env.CALDAV_URL,
						authMethod: 'Basic',
						username: 'dev',
						password: 'dev',
						calendars: [
							{
								name: 'Calendar',
								url: 'calendar/',
								components: ['VEVENT', 'VTODO']
							}
						]
					}
				]);
			}
			return [];
		}
		throw error;
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(contents) as unknown;
	} catch (error) {
		throw new SyntaxError(`Source configuration at ${file} is not valid JSON`, {
			cause: error
		});
	}
	return validateSources(parsed);
}

let sourcesPromise: Promise<ServerSource[]> | undefined;
let sourceGeneration = 0;
const log = createLogger('Sources');

export function getSourceGeneration(): number {
	return sourceGeneration;
}

export function publishSources(
	sources: ServerSource[],
	invalidate = true
): void {
	sourcesPromise = Promise.resolve(sources);
	if (invalidate) sourceGeneration += 1;
}

export function getSources(): Promise<ServerSource[]> {
	sourcesPromise ??= loadSources().then(
		(sources) => {
			log.info('Loaded source configuration', {
				sources: sources.length,
				providers: sources.map((source) => `${source.id}(${source.provider})`)
			});
			return sources;
		},
		(error: unknown) => {
			log.error('Loading source configuration failed', describeError(error));
			throw error;
		}
	);
	return sourcesPromise;
}

export function resetSourcesForTests(): void {
	sourcesPromise = undefined;
	sourceGeneration += 1;
}

export function setSourcesForTests(sources: ServerSource[]): void {
	publishSources(validateSources(sources));
}
