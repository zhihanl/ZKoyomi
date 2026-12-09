import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, rename, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type {
	CredentialChange,
	SourceDraft,
	SourceMetadata
} from '../calendar/source-settings.js';
import { HttpError } from './errors.js';
import { createLogger, describeError } from './log.js';
import {
	getSourceGeneration,
	loadSources,
	publishSources,
	validateSources,
	type ServerSource
} from './sources.js';

export function sourceFingerprint(source: ServerSource): string {
	return createHash('sha256')
		.update(JSON.stringify(validateSources([source])[0]))
		.digest('hex');
}

export function safeSource(source: ServerSource): SourceMetadata {
	const url =
		source.provider === 'caldav' && source.url
			? new URL(source.url)
			: undefined;
	if (url) {
		url.username = '';
		url.password = '';
	}
	return {
		id: source.id,
		provider: source.provider,
		name: source.name,
		url: url?.toString(),
		username: source.username,
		authMethod: source.authMethod,
		hasPassword: Boolean(source.password),
		hasAccessToken: Boolean(source.accessToken),
		hasRefreshToken: Boolean(source.refreshToken)
	};
}

function validateConfiguration(value: unknown): ServerSource[] {
	try {
		return validateSources(value);
	} catch (error) {
		throw new HttpError(
			400,
			error instanceof Error ? error.message : 'Source configuration is invalid'
		);
	}
}

function credentialChange(value: unknown): CredentialChange {
	if (value && typeof value === 'object' && 'action' in value) {
		if (value.action === 'keep' || value.action === 'clear')
			return { action: value.action };
		if (
			value.action === 'replace' &&
			'value' in value &&
			typeof value.value === 'string' &&
			value.value
		) {
			return { action: 'replace', value: value.value };
		}
	}
	throw new HttpError(
		400,
		'Credential change must explicitly keep, replace, or clear with a non-empty replacement'
	);
}

export function parseSourceDraft(value: unknown): SourceDraft {
	if (
		!value ||
		typeof value !== 'object' ||
		!('provider' in value) ||
		(value.provider !== 'caldav' && value.provider !== 'google') ||
		!('name' in value) ||
		typeof value.name !== 'string' ||
		!value.name.trim()
	) {
		throw new HttpError(400, 'Connection name and provider are required');
	}
	const optionalFields = {
		id: 'id' in value ? value.id : undefined,
		url: 'url' in value ? value.url : undefined,
		username: 'username' in value ? value.username : undefined
	};
	for (const [key, field] of Object.entries(optionalFields)) {
		if (field !== undefined && typeof field !== 'string')
			throw new HttpError(400, `Connection ${key} must be text`);
	}
	const id =
		'id' in value && typeof value.id === 'string' ? value.id : undefined;
	if (id !== undefined && !id.trim())
		throw new HttpError(400, 'Connection ID must not be empty');
	const authMethod = 'authMethod' in value ? value.authMethod : undefined;
	if (
		authMethod !== undefined &&
		authMethod !== 'Basic' &&
		authMethod !== 'Digest' &&
		authMethod !== 'Bearer'
	)
		throw new HttpError(400, 'Authentication method is invalid');
	return {
		id,
		provider: value.provider,
		name: value.name,
		url:
			'url' in value && typeof value.url === 'string' ? value.url : undefined,
		username:
			'username' in value && typeof value.username === 'string'
				? value.username
				: undefined,
		authMethod,
		password: credentialChange(
			'password' in value ? value.password : undefined
		),
		accessToken: credentialChange(
			'accessToken' in value ? value.accessToken : undefined
		)
	};
}

export function mergeSourceDraft(
	draft: SourceDraft,
	existing?: ServerSource
): ServerSource {
	if (
		!draft ||
		(draft.provider !== 'caldav' && draft.provider !== 'google') ||
		typeof draft.name !== 'string' ||
		!draft.name.trim()
	) {
		throw new HttpError(400, 'Connection name and provider are required');
	}
	if (existing && existing.provider !== draft.provider)
		throw new HttpError(400, 'Connection provider cannot be changed');
	if (!existing && draft.provider === 'google')
		throw new HttpError(
			400,
			'Use Sign in with Google to add a Google connection'
		);
	const merged: ServerSource = {
		...existing,
		id: existing?.id ?? randomUUID(),
		provider: draft.provider,
		name: draft.name.trim()
	};
	if (draft.provider === 'caldav') {
		if (typeof draft.url !== 'string')
			throw new HttpError(400, 'CalDAV URL is required');
		let url: URL;
		try {
			url = new URL(draft.url);
		} catch {
			throw new HttpError(400, 'CalDAV URL must be an absolute HTTP(S) URL');
		}
		if (
			!['http:', 'https:'].includes(url.protocol) ||
			url.username ||
			url.password
		) {
			throw new HttpError(
				400,
				'CalDAV URL must use HTTP(S) without embedded credentials'
			);
		}
		merged.url = url.toString();
		if (draft.username !== undefined && typeof draft.username !== 'string')
			throw new HttpError(400, 'Username must be text');
		if (draft.username !== undefined) merged.username = draft.username;
		if (draft.authMethod !== undefined) merged.authMethod = draft.authMethod;
		for (const key of ['password', 'accessToken'] as const) {
			const change = draft[key];
			if (!change || !['keep', 'clear', 'replace'].includes(change.action))
				throw new HttpError(
					400,
					'Credential change must explicitly keep, replace, or clear'
				);
			if (change.action === 'clear') delete merged[key];
			if (change.action === 'replace') {
				if (typeof change.value !== 'string' || !change.value)
					throw new HttpError(400, 'Replacement credential must not be empty');
				merged[key] = change.value;
			}
		}
	}
	return validateConfiguration([merged])[0];
}

const log = createLogger('Sources');

export function createSourceRepository(
	file = resolve(process.cwd(), 'data/sources.json')
) {
	let tail: Promise<void> = Promise.resolve();
	async function read() {
		const sources = await loadSources(file);
		const revision = createHash('sha256')
			.update(JSON.stringify(sources))
			.digest('hex');
		return { sources, revision };
	}
	function serialize<T>(operation: () => Promise<T>): Promise<T> {
		const result = tail.then(operation);
		tail = result.then(
			() => undefined,
			() => undefined
		);
		return result;
	}
	async function write(
		sources: ServerSource[],
		invalidate = true
	): Promise<void> {
		const validated = validateConfiguration(sources);
		const directory = dirname(file);
		const temporary = `${file}.${randomUUID()}.tmp`;
		let created = false;
		let committed = false;
		try {
			await mkdir(directory, { recursive: true, mode: 0o700 });
			const handle = await open(temporary, 'wx', 0o600);
			created = true;
			try {
				await handle.writeFile(`${JSON.stringify(validated, null, '\t')}\n`);
				await handle.sync();
			} finally {
				await handle.close();
			}
			await rename(temporary, file);
			committed = true;
			publishSources(validated, invalidate);
			log.debug('Configuration written', {
				sources: validated.length,
				invalidateCaches: invalidate
			});
			const directoryHandle = await open(directory, 'r');
			try {
				await directoryHandle.sync();
			} finally {
				await directoryHandle.close();
			}
		} catch (error) {
			log.error('Writing configuration failed', {
				committed,
				...describeError(error)
			});
			throw new HttpError(
				500,
				committed
					? 'Configuration was replaced but durability could not be confirmed. Reload Sources before retrying.'
					: 'Could not save source configuration. Previous connections are unchanged.'
			);
		} finally {
			if (created && !committed) await unlink(temporary);
		}
	}
	function mutate(
		revision: string,
		update: (
			sources: ServerSource[]
		) => ServerSource[] | Promise<ServerSource[]>
	) {
		return serialize(async () => {
			const current = await read();
			if (current.revision !== revision)
				throw new HttpError(
					409,
					'Source configuration changed. Reload Sources and retry.',
					true
				);
			await write(await update(current.sources));
			return read();
		});
	}
	return {
		read,
		mutate,
		// The guarded operation must not call another source-repository mutation.
		withUnchangedGeneration: <T>(
			generation: number,
			operation: () => Promise<T>
		) =>
			serialize(() => {
				if (getSourceGeneration() !== generation)
					throw new HttpError(
						409,
						'Connections changed while validating sync calendars. Reload and retry.',
						true
					);
				return operation();
			}),
		save: (revision: string, draft: SourceDraft) =>
			mutate(revision, (sources) => {
				const existing = draft.id
					? sources.find((source) => source.id === draft.id)
					: undefined;
				if (draft.id && !existing)
					throw new HttpError(404, 'Connection not found');
				const merged = mergeSourceDraft(draft, existing);
				log.info(existing ? 'Connection updated' : 'Connection added', {
					source: merged.id,
					provider: merged.provider,
					authMethod:
						merged.provider === 'caldav' ? merged.authMethod : undefined,
					configuredCalendars: merged.calendars?.length
				});
				return existing
					? sources.map((source) => (source.id === merged.id ? merged : source))
					: [...sources, merged];
			}),
		remove: (revision: string, id: string) =>
			mutate(revision, (sources) => {
				if (!sources.some((source) => source.id === id))
					throw new HttpError(404, 'Connection not found');
				log.info('Connection removed', { source: id });
				return sources.filter((source) => source.id !== id);
			}),
		rename: (revision: string, id: string, name: string) =>
			mutate(revision, (sources) => {
				if (!name.trim())
					throw new HttpError(400, 'Connection name is required');
				if (!sources.some((source) => source.id === id))
					throw new HttpError(404, 'Connection not found');
				log.info('Connection renamed', { source: id });
				return sources.map((source) =>
					source.id === id ? { ...source, name: name.trim() } : source
				);
			}),
		setCalendarSelection: (
			revision: string,
			id: string,
			selection: { id: string; enabled: boolean }[]
		) =>
			mutate(revision, (sources) => {
				const source = sources.find((entry) => entry.id === id);
				if (!source) throw new HttpError(404, 'Connection not found');
				const prefix = `${source.provider}:${source.id}:`;
				const seen = new Set<string>();
				const disabled = new Set(source.disabledCalendarIds ?? []);
				for (const calendar of selection) {
					if (
						typeof calendar.id !== 'string' ||
						!calendar.id.startsWith(prefix) ||
						!/^[A-Za-z0-9_-]+$/.test(calendar.id.slice(prefix.length)) ||
						typeof calendar.enabled !== 'boolean' ||
						seen.has(calendar.id)
					)
						throw new HttpError(400, 'Calendar selection is invalid');
					seen.add(calendar.id);
					if (calendar.enabled) disabled.delete(calendar.id);
					else disabled.add(calendar.id);
				}
				log.info('Calendar selection changed', {
					source: id,
					changed: selection.length,
					disabled: disabled.size
				});
				return sources.map((entry) =>
					entry.id === id
						? { ...entry, disabledCalendarIds: [...disabled].sort() }
						: entry
				);
			}),
		updateTokens: (
			original: ServerSource,
			tokens: {
				access_token?: string | null;
				refresh_token?: string | null;
				expiry_date?: number | null;
			}
		) =>
			serialize(async () => {
				const { sources } = await read();
				const current = sources.find((source) => source.id === original.id);
				if (
					!current ||
					sourceFingerprint(current) !== sourceFingerprint(original)
				) {
					log.warn('Token refresh discarded: connection changed meanwhile', {
						source: original.id
					});
					throw new HttpError(
						409,
						'Google connection changed during token refresh. Retry with the current connection.',
						true
					);
				}
				const refreshed = {
					...current,
					...(tokens.access_token ? { accessToken: tokens.access_token } : {}),
					...(tokens.refresh_token
						? { refreshToken: tokens.refresh_token }
						: {}),
					...(tokens.expiry_date ? { tokenExpiry: tokens.expiry_date } : {})
				};
				await write(
					sources.map((source) =>
						source.id === current.id ? refreshed : source
					),
					false
				);
				log.debug('Stored refreshed Google tokens', {
					source: current.id,
					expiresAt: refreshed.tokenExpiry
						? new Date(refreshed.tokenExpiry).toISOString()
						: undefined
				});
				return refreshed;
			})
	};
}

export const sourceRepository = createSourceRepository();
