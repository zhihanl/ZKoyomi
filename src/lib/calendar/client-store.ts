import { get, writable } from 'svelte/store';
import { Temporal } from 'temporal-polyfill';
import {
	assertCalendarItemInvariants,
	isScheduledItem,
	parseCalendarItem
} from './item.js';
import type {
	CalendarItem,
	ItemPatch,
	ItemDelete,
	ItemSource,
	ScheduledItem,
	TaskInfo,
	ZonedDateTime
} from './types.js';

export interface ItemFetchRange {
	from: string;
	to: string;
}

export interface ItemStoreState {
	/** Only items with dates; undated tasks belong to the task store. */
	items: ScheduledItem[];
	loading: boolean;
	error: string | null;
	notice: string | null;
}

export interface ItemCreate {
	calendarId: string;
	title: string;
	allDay: boolean;
	/** Omitted or null for undated tasks. */
	start?: string | null;
	end?: string | null;
	kind: 'event' | 'task';
	status?: TaskInfo['status'];
	location?: string | null;
	description?: string | null;
	availability?: CalendarItem['availability'];
	visibility?: CalendarItem['visibility'];
	timeZone?: string | null;
	recurrence?: CalendarItem['recurrenceRule'];
	recurrenceRule?: CalendarItem['recurrenceRule'];
	reminders?: CalendarItem['reminders'];
	participants?: CalendarItem['participants'];
	notifyParticipants?: boolean;
}

export type FetchLike = typeof fetch;

export class ApiResponseError extends Error {
	constructor(
		message: string,
		readonly conflict = false
	) {
		super(message);
	}
}

export class RecurrenceChangeError extends ApiResponseError {
	constructor(
		message: string,
		readonly affectedOccurrences: string[]
	) {
		super(message);
	}
}

export function getPrefetchRange(
	visibleStart: ZonedDateTime,
	visibleEnd: ZonedDateTime,
	rangeDays: number
): ItemFetchRange {
	if (!Number.isInteger(rangeDays) || rangeDays <= 0) {
		throw new RangeError(
			'Visible range length must be a positive number of days'
		);
	}
	if (
		visibleStart.toInstant().epochNanoseconds >=
		visibleEnd.toInstant().epochNanoseconds
	) {
		throw new RangeError('Visible range end must be after start');
	}
	return {
		from: visibleStart.subtract({ days: rangeDays }).toString(),
		to: visibleEnd.add({ days: rangeDays }).toString()
	};
}

export function mergeItemsById<T extends CalendarItem>(
	current: readonly T[],
	incoming: readonly T[]
): T[] {
	const byId = new Map(current.map((item) => [item.id, item]));
	for (const item of incoming) byId.set(item.id, item);
	return [...byId.values()];
}

export function parseItems(payload: unknown): CalendarItem[] {
	if (!Array.isArray(payload)) {
		throw new TypeError('Items API response must be an array');
	}
	return payload.map((item) => parseCalendarItem(JSON.stringify(item)));
}

export function responseErrorMessage(
	payload: unknown,
	status: number,
	fallback = 'Could not load calendar items'
): string {
	if (
		typeof payload === 'object' &&
		payload !== null &&
		'error' in payload &&
		typeof payload.error === 'string'
	) {
		return payload.error;
	}
	return `${fallback} (HTTP ${status})`;
}

function replaceScheduled(
	items: readonly ScheduledItem[],
	itemId: string,
	replacement: CalendarItem,
	insert = false
): ScheduledItem[] {
	if (!isScheduledItem(replacement))
		return items.filter((item) => item.id !== itemId);
	if (items.some((item) => item.id === itemId))
		return items.map((item) => (item.id === itemId ? replacement : item));
	return insert ? [...items, replacement] : [...items];
}

/** Sends an item creation without touching any local store. */
export async function requestItemCreate(
	fetcher: FetchLike,
	draft: ItemCreate
): Promise<CalendarItem> {
	const response = await fetcher('/api/items', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(draft)
	});
	let payload: unknown;
	try {
		payload = await response.json();
	} catch (error) {
		throw new Error('Item creation API returned invalid JSON', {
			cause: error
		});
	}
	if (!response.ok) {
		throw new ApiResponseError(
			responseErrorMessage(payload, response.status, 'Could not create entry')
		);
	}
	return parseCalendarItem(JSON.stringify(payload));
}

/** Sends an item patch without touching any local store. */
export async function requestItemPatch(
	fetcher: FetchLike,
	itemId: string,
	patch: ItemPatch,
	etag: string | null
): Promise<CalendarItem> {
	const response = await fetcher(`/api/items/${encodeURIComponent(itemId)}`, {
		method: 'PATCH',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ ...patch, etag })
	});
	let payload: unknown;
	try {
		payload = await response.json();
	} catch (error) {
		throw new Error('Item update API returned invalid JSON', {
			cause: error
		});
	}
	if (!response.ok) {
		if (
			typeof payload === 'object' &&
			payload !== null &&
			'affectedOccurrences' in payload &&
			Array.isArray(payload.affectedOccurrences) &&
			payload.affectedOccurrences.every((value) => typeof value === 'string')
		)
			throw new RecurrenceChangeError(
				responseErrorMessage(payload, response.status),
				payload.affectedOccurrences
			);
		const conflict =
			typeof payload === 'object' &&
			payload !== null &&
			'conflict' in payload &&
			payload.conflict === true;
		throw new ApiResponseError(
			responseErrorMessage(payload, response.status),
			conflict
		);
	}
	return parseCalendarItem(JSON.stringify(payload));
}

/** Sends an item deletion without touching any local store. */
export async function requestItemDelete(
	fetcher: FetchLike,
	itemId: string,
	options: ItemDelete = {}
): Promise<void> {
	const response = await fetcher(`/api/items/${encodeURIComponent(itemId)}`, {
		method: 'DELETE',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(options)
	});
	let payload: unknown;
	try {
		payload = await response.json();
	} catch (error) {
		if (response.status !== 204) {
			throw new Error('Item delete API returned invalid JSON', {
				cause: error
			});
		}
	}
	if (!response.ok) {
		const conflict =
			typeof payload === 'object' &&
			payload !== null &&
			'conflict' in payload &&
			payload.conflict === true;
		throw new ApiResponseError(
			responseErrorMessage(payload, response.status),
			conflict
		);
	}
}

/** Reads the provider's stored representation of an item for debugging. */
export async function requestItemSource(
	fetcher: FetchLike,
	itemId: string
): Promise<ItemSource> {
	const response = await fetcher(
		`/api/items/${encodeURIComponent(itemId)}/source`
	);
	let payload: unknown;
	try {
		payload = await response.json();
	} catch (error) {
		throw new Error('Item source API returned invalid JSON', { cause: error });
	}
	if (!response.ok)
		throw new Error(
			responseErrorMessage(payload, response.status, 'Could not load raw data')
		);
	return payload as ItemSource;
}

/** Applies a patch locally for optimistic updates. */
export function applyItemPatch(
	original: CalendarItem,
	patch: ItemPatch
): CalendarItem {
	const allDay =
		patch.start === null ? false : (patch.allDay ?? original.allDay);
	const parse = (value: string) =>
		allDay
			? Temporal.PlainDate.from(value)
			: Temporal.ZonedDateTime.from(value);
	const start =
		patch.start === undefined
			? original.start
			: patch.start === null
				? null
				: parse(patch.start);
	const end =
		patch.end === undefined
			? original.end
			: patch.end === null
				? null
				: parse(patch.end);
	const task =
		original.task === null || patch.status === undefined
			? original.task
			: {
					...original.task,
					status: patch.status,
					completedAt:
						patch.status === 'COMPLETED'
							? Temporal.Now.instant()
							: patch.status === 'NEEDS-ACTION'
								? null
								: original.task.completedAt
				};
	const datesChanged = patch.start !== undefined || patch.end !== undefined;
	const scheduledTask =
		task && datesChanged
			? {
					...task,
					timing:
						start === null
							? ('undated' as const)
							: allDay
								? ('date' as const)
								: task.timing === 'undated' || task.timing === 'date'
									? ('start-due' as const)
									: task.timing,
					start,
					due:
						end instanceof Temporal.PlainDate ? end.subtract({ days: 1 }) : end
				}
			: task;
	const optimistic: CalendarItem = {
		...original,
		title: patch.title ?? original.title,
		calendarId: patch.calendarId ?? original.calendarId,
		location: patch.location === undefined ? original.location : patch.location,
		description:
			patch.description === undefined
				? original.description
				: patch.description,
		availability: patch.availability ?? original.availability,
		visibility: patch.visibility ?? original.visibility,
		timeZone: patch.timeZone ?? original.timeZone,
		recurrenceRule:
			patch.recurrenceRule !== undefined
				? patch.recurrenceRule
				: patch.recurrence !== undefined
					? patch.recurrence
					: original.recurrenceRule,
		reminders:
			patch.reminders === undefined
				? original.reminders
				: (patch.reminders ?? []),
		participants:
			patch.participants === undefined
				? original.participants
				: (patch.participants ?? []),
		allDay,
		start,
		end,
		task: scheduledTask
	};
	assertCalendarItemInvariants(optimistic);
	return optimistic;
}

export function createItemStore(fetcher: FetchLike = fetch) {
	const state = writable<ItemStoreState>({
		items: [],
		loading: false,
		error: null,
		notice: null
	});
	let lastRange: ItemFetchRange | null = null;
	let generation = 0;
	const invalidatedAt = new Map<string, number>();

	function pruneCalendars(calendarIds: ReadonlySet<string>): void {
		generation += 1;
		for (const id of calendarIds) invalidatedAt.set(id, generation);
		state.update((current) => ({
			...current,
			items: current.items.filter((item) => !calendarIds.has(item.calendarId)),
			loading: false
		}));
	}

	function isCurrent(calendarId: string, startedAt: number): boolean {
		return (invalidatedAt.get(calendarId) ?? 0) <= startedAt;
	}

	async function load(range: ItemFetchRange, replace = false): Promise<void> {
		if (replace) generation += 1;
		const startedAt = generation;
		lastRange = range;
		state.update((current) => ({ ...current, loading: true, error: null }));
		try {
			const query = new URLSearchParams({ from: range.from, to: range.to });
			const response = await fetcher(`/api/items?${query}`);
			let payload: unknown;
			try {
				payload = await response.json();
			} catch (error) {
				throw new Error('Items API returned invalid JSON', { cause: error });
			}
			if (!response.ok)
				throw new ApiResponseError(
					responseErrorMessage(payload, response.status)
				);
			const items = parseItems(payload).filter(isScheduledItem);
			if (startedAt !== generation) return;
			state.update((current) => ({
				items: replace ? items : mergeItemsById(current.items, items),
				loading: false,
				error: null,
				notice: current.notice
			}));
		} catch (error) {
			if (startedAt !== generation) return;
			const message =
				error instanceof Error
					? error.message
					: 'Could not load calendar items';
			state.update((current) => ({
				...current,
				loading: false,
				error: message
			}));
			throw error;
		}
	}

	async function update(
		itemId: string,
		patch: ItemPatch
	): Promise<CalendarItem> {
		const startedAt = generation;
		let original: ScheduledItem | undefined;
		state.update((current) => {
			original = current.items.find((item) => item.id === itemId);
			if (!original) return current;
			const optimistic = applyItemPatch(original, patch);
			return {
				...current,
				items: replaceScheduled(current.items, itemId, optimistic),
				error: null,
				notice: null
			};
		});
		if (!original) throw new Error(`Calendar item "${itemId}" was not found`);
		try {
			const saved = await requestItemPatch(
				fetcher,
				itemId,
				patch,
				original.etag
			);
			if (!isCurrent(saved.calendarId, startedAt))
				throw new Error(
					'Connection changed while saving. Reload the calendar.'
				);
			state.update((current) => ({
				...current,
				items: replaceScheduled(current.items, itemId, saved),
				error: null,
				notice: null
			}));
			return saved;
		} catch (error) {
			const message =
				error instanceof Error ? error.message : 'Could not save calendar item';
			state.update((current) => ({
				...current,
				items:
					original && isCurrent(original.calendarId, startedAt)
						? replaceScheduled(current.items, itemId, original, true)
						: current.items,
				error: message,
				notice: message
			}));
			if (error instanceof ApiResponseError && error.conflict && lastRange) {
				try {
					await load(lastRange);
				} catch (refreshError) {
					const refreshMessage =
						refreshError instanceof Error
							? refreshError.message
							: 'refresh failed';
					state.update((current) => ({
						...current,
						notice: `${message}; refreshing the item also failed: ${refreshMessage}`
					}));
				}
			}
			throw error;
		}
	}

	async function create(draft: ItemCreate): Promise<CalendarItem> {
		const startedAt = generation;
		const item = await requestItemCreate(fetcher, draft);
		if (!isCurrent(item.calendarId, startedAt))
			throw new Error(
				'Connection changed while creating. Reload the calendar.'
			);
		state.update((current) => ({
			...current,
			items: isScheduledItem(item)
				? mergeItemsById(current.items, [item])
				: current.items,
			error: null,
			notice: null
		}));
		return item;
	}

	async function remove(
		itemId: string,
		options: ItemDelete = {}
	): Promise<void> {
		const startedAt = generation;
		let original: ScheduledItem | undefined;
		state.update((current) => {
			original = current.items.find((item) => item.id === itemId);
			if (!original) return current;
			return {
				...current,
				items: current.items.filter((item) => item.id !== itemId),
				error: null,
				notice: null
			};
		});
		if (!original) throw new Error(`Calendar item "${itemId}" was not found`);
		const itemToRestore = original;

		try {
			await requestItemDelete(fetcher, itemId, {
				etag: itemToRestore.etag,
				seriesEtag: itemToRestore.seriesEtag,
				...options
			});
			state.update((current) => ({ ...current, error: null, notice: null }));
		} catch (error) {
			const message =
				error instanceof Error
					? error.message
					: 'Could not delete calendar item';
			state.update((current) => ({
				...current,
				items: isCurrent(itemToRestore.calendarId, startedAt)
					? mergeItemsById(current.items, [itemToRestore])
					: current.items,
				error: message,
				notice: message
			}));
			if (error instanceof ApiResponseError && error.conflict && lastRange) {
				try {
					await load(lastRange);
				} catch (refreshError) {
					const refreshMessage =
						refreshError instanceof Error
							? refreshError.message
							: 'refresh failed';
					state.update((current) => ({
						...current,
						notice: `${message}; refreshing the item also failed: ${refreshMessage}`
					}));
				}
			}
			throw error;
		}
	}

	/** Inserts or replaces an item saved through another store. */
	function upsertLocal(item: CalendarItem): void {
		state.update((current) => ({
			...current,
			items: replaceScheduled(current.items, item.id, item, true)
		}));
	}

	function removeLocal(itemId: string): void {
		state.update((current) => ({
			...current,
			items: current.items.filter((item) => item.id !== itemId)
		}));
	}

	function has(itemId: string): boolean {
		return get(state).items.some((item) => item.id === itemId);
	}

	return {
		state,
		load,
		create,
		update,
		remove,
		pruneCalendars,
		upsertLocal,
		removeLocal,
		has
	};
}
