import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { calendarId } from '../../calendar/presentation.js';
import { HttpError } from '../errors.js';

export interface SyncConnection {
	id: string;
	taskCalendarId: string;
	googleCalendarId: string;
	taskCalendarIdentity: string;
	googleCalendarIdentity: string;
	state: SyncOperationalState;
}

export interface SyncIssueDetail {
	/** Task UID, or the resource URL when the task could not be read. */
	taskId: string;
	title: string | null;
	reason: string;
	/** CalDAV resource URL, so the task can be located outside ZKoyomi. */
	url?: string;
	/** Task STATUS as written, or NEEDS-ACTION when absent. */
	status?: string;
	/** DTSTART, DUE, and DURATION as written in the resource, or "none". */
	start?: string;
	due?: string;
	duration?: string;
	/** RECURRENCE-ID when the problem concerns one occurrence of a series. */
	occurrence?: string;
}

/** Optional locating fields of a sync issue detail, in display order. */
export const SYNC_ISSUE_DETAIL_FIELDS = [
	'status',
	'start',
	'due',
	'duration',
	'occurrence',
	'url'
] as const;

export interface SyncIssue {
	id: string;
	type: 'undated' | 'unsupported';
	taskIds: string[];
	details: SyncIssueDetail[];
}

/** Human-readable fallback used when stored issues predate per-task details. */
export function defaultIssueReason(type: SyncIssue['type']): string {
	return type === 'undated'
		? 'Task has neither a start nor a due date'
		: 'Task or schedule could not be mirrored';
}

export interface SyncOperationalState {
	lastSuccessfulSync: string | null;
	lastError:
		| 'caldav-unavailable'
		| 'google-unavailable'
		| 'google-reconnect'
		| 'calendar-unavailable'
		| 'storage-error'
		| 'unexpected'
		| null;
	issues: SyncIssue[];
}

export interface SyncConfiguration {
	version: 1;
	connections: SyncConnection[];
	/** Minutes between full reconciliations with Google while CalDAV is unchanged. */
	reconcileMinutes: number;
}

export const DEFAULT_RECONCILE_MINUTES = 15;
export const MIN_RECONCILE_MINUTES = 1;
export const MAX_RECONCILE_MINUTES = 24 * 60;

export function validateReconcileMinutes(value: unknown): number {
	if (
		typeof value !== 'number' ||
		!Number.isInteger(value) ||
		value < MIN_RECONCILE_MINUTES ||
		value > MAX_RECONCILE_MINUTES
	)
		throw new TypeError(
			`Reconcile interval must be a whole number of minutes from ${MIN_RECONCILE_MINUTES} to ${MAX_RECONCILE_MINUTES}`
		);
	return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function emptySyncOperationalState(): SyncOperationalState {
	return { lastSuccessfulSync: null, lastError: null, issues: [] };
}

function hasOnlyKeys(record: Record<string, unknown>, keys: string[]): boolean {
	return Object.keys(record).every((key) => keys.includes(key));
}

function nonempty(value: unknown): value is string {
	return typeof value === 'string' && value.length > 0;
}

function validateIssueDetails(value: unknown): SyncIssueDetail[] {
	if (!Array.isArray(value))
		throw new TypeError('Sync issue details are invalid');
	return value.map((entry: unknown): SyncIssueDetail => {
		if (
			!isRecord(entry) ||
			!hasOnlyKeys(entry, [
				'taskId',
				'title',
				'reason',
				...SYNC_ISSUE_DETAIL_FIELDS
			]) ||
			!nonempty(entry.taskId) ||
			(entry.title !== null && typeof entry.title !== 'string') ||
			!nonempty(entry.reason) ||
			SYNC_ISSUE_DETAIL_FIELDS.some(
				(field) => entry[field] !== undefined && !nonempty(entry[field])
			)
		)
			throw new TypeError('Sync issue detail is invalid');
		const detail: SyncIssueDetail = {
			taskId: entry.taskId,
			title: entry.title ?? null,
			reason: entry.reason
		};
		for (const field of SYNC_ISSUE_DETAIL_FIELDS) {
			const fieldValue = entry[field];
			if (nonempty(fieldValue)) detail[field] = fieldValue;
		}
		return detail;
	});
}

function validateOperationalState(value: unknown): SyncOperationalState {
	if (
		!isRecord(value) ||
		!hasOnlyKeys(value, ['lastSuccessfulSync', 'lastError', 'issues']) ||
		(value.lastSuccessfulSync !== null &&
			(typeof value.lastSuccessfulSync !== 'string' ||
				!Number.isFinite(Date.parse(value.lastSuccessfulSync)))) ||
		(value.lastError !== null &&
			value.lastError !== 'caldav-unavailable' &&
			value.lastError !== 'google-unavailable' &&
			value.lastError !== 'google-reconnect' &&
			value.lastError !== 'calendar-unavailable' &&
			value.lastError !== 'storage-error' &&
			value.lastError !== 'unexpected') ||
		!Array.isArray(value.issues)
	)
		throw new TypeError('Sync operational state is invalid');
	const issues = value.issues.map((entry: unknown): SyncIssue => {
		if (
			!isRecord(entry) ||
			!hasOnlyKeys(entry, ['id', 'type', 'taskIds', 'details']) ||
			!nonempty(entry.id) ||
			(entry.type !== 'undated' && entry.type !== 'unsupported') ||
			!Array.isArray(entry.taskIds) ||
			!entry.taskIds.every(nonempty)
		)
			throw new TypeError('Sync issue is invalid');
		const type = entry.type;
		const details: SyncIssueDetail[] =
			entry.details === undefined
				? entry.taskIds.map((taskId: string) => ({
						taskId,
						title: null,
						reason: defaultIssueReason(type)
					}))
				: validateIssueDetails(entry.details);
		return { id: entry.id, type, taskIds: entry.taskIds, details };
	});
	if (new Set(issues.map((issue) => issue.id)).size !== issues.length)
		throw new TypeError('Sync issue IDs are duplicated');
	return {
		lastSuccessfulSync: value.lastSuccessfulSync,
		lastError: value.lastError,
		issues
	};
}

function validateConfiguration(value: unknown): SyncConfiguration {
	if (
		!isRecord(value) ||
		value.version !== 1 ||
		!Array.isArray(value.connections) ||
		Object.keys(value).some(
			(key) => !['version', 'connections', 'reconcileMinutes'].includes(key)
		)
	)
		throw new TypeError('Sync configuration is invalid');
	const reconcileMinutes =
		value.reconcileMinutes === undefined
			? DEFAULT_RECONCILE_MINUTES
			: validateReconcileMinutes(value.reconcileMinutes);

	const ids = new Set<string>();
	const taskCalendars = new Set<string>();
	const googleCalendars = new Set<string>();
	const taskIdentities = new Set<string>();
	const googleIdentities = new Set<string>();
	const connections = value.connections.map(
		(entry: unknown): SyncConnection => {
			if (
				!isRecord(entry) ||
				Object.keys(entry).some(
					(key) =>
						![
							'id',
							'taskCalendarId',
							'googleCalendarId',
							'taskCalendarIdentity',
							'googleCalendarIdentity',
							'state'
						].includes(key)
				) ||
				typeof entry.id !== 'string' ||
				!/^[A-Za-z0-9_-]+$/.test(entry.id) ||
				!calendarId(entry.taskCalendarId) ||
				!entry.taskCalendarId.startsWith('caldav:') ||
				!calendarId(entry.googleCalendarId) ||
				!entry.googleCalendarId.startsWith('google:') ||
				typeof entry.taskCalendarIdentity !== 'string' ||
				!/^[a-f0-9]{64}$/.test(entry.taskCalendarIdentity) ||
				typeof entry.googleCalendarIdentity !== 'string' ||
				!/^[a-f0-9]{64}$/.test(entry.googleCalendarIdentity)
			)
				throw new TypeError('Sync connection is invalid');

			if (
				ids.has(entry.id) ||
				taskCalendars.has(entry.taskCalendarId) ||
				googleCalendars.has(entry.googleCalendarId) ||
				taskIdentities.has(entry.taskCalendarIdentity) ||
				googleIdentities.has(entry.googleCalendarIdentity)
			)
				throw new TypeError('A calendar is already used by another sync');
			ids.add(entry.id);
			taskCalendars.add(entry.taskCalendarId);
			googleCalendars.add(entry.googleCalendarId);
			taskIdentities.add(entry.taskCalendarIdentity);
			googleIdentities.add(entry.googleCalendarIdentity);
			return {
				id: entry.id,
				taskCalendarId: entry.taskCalendarId,
				googleCalendarId: entry.googleCalendarId,
				taskCalendarIdentity: entry.taskCalendarIdentity,
				googleCalendarIdentity: entry.googleCalendarIdentity,
				state: validateOperationalState(entry.state)
			};
		}
	);
	return { version: 1, connections, reconcileMinutes };
}

export function createTaskSyncRepository(
	file = resolve(process.cwd(), 'data/task-sync.json')
) {
	let tail: Promise<void> = Promise.resolve();

	function snapshot(configuration: SyncConfiguration) {
		return {
			configuration,
			revision: createHash('sha256')
				.update(JSON.stringify(configuration))
				.digest('hex')
		};
	}

	async function read() {
		let contents: string;
		try {
			contents = await readFile(file, 'utf8');
		} catch (error) {
			if (
				error &&
				typeof error === 'object' &&
				'code' in error &&
				error.code === 'ENOENT'
			)
				return snapshot({
					version: 1,
					connections: [],
					reconcileMinutes: DEFAULT_RECONCILE_MINUTES
				});
			throw new HttpError(500, 'Could not read task sync configuration');
		}
		try {
			return snapshot(validateConfiguration(JSON.parse(contents)));
		} catch {
			throw new HttpError(
				500,
				'Saved task sync configuration is invalid; restore it before saving'
			);
		}
	}

	function save(revision: string, value: unknown) {
		const result = tail.then(async () => {
			const current = await read();
			if (current.revision !== revision)
				throw new HttpError(
					409,
					'Task sync configuration changed. Reload and retry.',
					true
				);
			let configuration: SyncConfiguration;
			try {
				configuration = validateConfiguration(value);
			} catch (error) {
				throw new HttpError(
					400,
					error instanceof Error
						? error.message
						: 'Sync configuration is invalid'
				);
			}

			const directory = dirname(file);
			const temporary = `${file}.${randomUUID()}.tmp`;
			let created = false;
			let committed = false;
			try {
				await mkdir(directory, { recursive: true, mode: 0o700 });
				const handle = await open(temporary, 'wx', 0o600);
				created = true;
				try {
					await handle.writeFile(
						`${JSON.stringify(configuration, null, '\t')}\n`
					);
					await handle.sync();
				} finally {
					await handle.close();
				}
				await rename(temporary, file);
				committed = true;
				const directoryHandle = await open(directory, 'r');
				try {
					await directoryHandle.sync();
				} finally {
					await directoryHandle.close();
				}
			} catch {
				throw new HttpError(
					500,
					committed
						? 'Task sync configuration was replaced but durability could not be confirmed. Reload before retrying.'
						: 'Could not save task sync configuration. Previous configuration is unchanged.'
				);
			} finally {
				if (created && !committed) await unlink(temporary);
			}
			return snapshot(configuration);
		});
		tail = result.then(
			() => undefined,
			() => undefined
		);
		return result;
	}

	return { read, save };
}

export const taskSyncRepository = createTaskSyncRepository();

/** Applies a state change to one connection, retrying concurrent saves. */
export async function updateConnectionState(
	repository: Pick<
		ReturnType<typeof createTaskSyncRepository>,
		'read' | 'save'
	>,
	connectionId: string,
	update: (state: SyncOperationalState) => SyncOperationalState
): Promise<boolean> {
	for (let attempt = 0; ; attempt++) {
		const { configuration, revision } = await repository.read();
		if (!configuration.connections.some((entry) => entry.id === connectionId))
			return false;
		try {
			await repository.save(revision, {
				...configuration,
				connections: configuration.connections.map((entry) =>
					entry.id === connectionId
						? { ...entry, state: update(entry.state) }
						: entry
				)
			});
			return true;
		} catch (error) {
			if (!(error instanceof HttpError) || error.status !== 409 || attempt >= 2)
				throw error;
		}
	}
}
