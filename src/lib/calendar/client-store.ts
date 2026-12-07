import { writable } from 'svelte/store';
import { Temporal } from 'temporal-polyfill';
import { assertCalendarItemInvariants, parseCalendarItem } from './item.js';
import type {
	CalendarItem,
	ItemPatch,
	TaskInfo,
	ZonedDateTime
} from './types.js';

export interface ItemFetchRange {
	from: string;
	to: string;
}

export interface ItemStoreState {
	items: CalendarItem[];
	loading: boolean;
	error: string | null;
	notice: string | null;
}

export interface ItemCreate {
	calendarId: string;
	title: string;
	allDay: boolean;
	start: string;
	end: string;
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

type FetchLike = typeof fetch;

class ApiResponseError extends Error {
	constructor(
		message: string,
		readonly conflict = false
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

export function mergeItemsById(
	current: readonly CalendarItem[],
	incoming: readonly CalendarItem[]
): CalendarItem[] {
	const byId = new Map(current.map((item) => [item.id, item]));
	for (const item of incoming) byId.set(item.id, item);
	return [...byId.values()];
}

function parseItems(payload: unknown): CalendarItem[] {
	if (!Array.isArray(payload)) {
		throw new TypeError('Items API response must be an array');
	}
	return payload.map((item) => parseCalendarItem(JSON.stringify(item)));
}

function responseErrorMessage(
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

	async function load(range: ItemFetchRange): Promise<void> {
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
			const items = parseItems(payload);
			if (startedAt !== generation) return;
			state.update((current) => ({
				items: mergeItemsById(current.items, items),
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
		let original: CalendarItem | undefined;
		state.update((current) => {
			original = current.items.find((item) => item.id === itemId);
			if (!original) return current;
			const allDay = patch.allDay ?? original.allDay;
			const start =
				patch.start === undefined
					? original.start
					: allDay
						? Temporal.PlainDate.from(patch.start)
						: Temporal.ZonedDateTime.from(patch.start);
			const end =
				patch.end === undefined
					? original.end
					: allDay
						? Temporal.PlainDate.from(patch.end)
						: Temporal.ZonedDateTime.from(patch.end);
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
			const optimistic: CalendarItem = {
				...original,
				title: patch.title ?? original.title,
				calendarId: patch.calendarId ?? original.calendarId,
				location:
					patch.location === undefined ? original.location : patch.location,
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
				task
			};
			assertCalendarItemInvariants(optimistic);
			return {
				...current,
				items: current.items.map((item) =>
					item.id === itemId ? optimistic : item
				),
				error: null,
				notice: null
			};
		});
		if (!original) throw new Error(`Calendar item "${itemId}" was not found`);
		try {
			const response = await fetcher(
				`/api/items/${encodeURIComponent(itemId)}`,
				{
					method: 'PATCH',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ ...patch, etag: original.etag })
				}
			);
			let payload: unknown;
			try {
				payload = await response.json();
			} catch (error) {
				throw new Error('Item update API returned invalid JSON', {
					cause: error
				});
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
			const saved = parseCalendarItem(JSON.stringify(payload));
			if (!isCurrent(saved.calendarId, startedAt))
				throw new Error(
					'Connection changed while saving. Reload the calendar.'
				);
			state.update((current) => ({
				...current,
				items: current.items.map((item) => (item.id === itemId ? saved : item)),
				error: null,
				notice: null
			}));
			return saved;
		} catch (error) {
			const message =
				error instanceof Error ? error.message : 'Could not save calendar item';
			state.update((current) => ({
				...current,
				items: current.items.map((item) =>
					item.id === itemId &&
					original &&
					isCurrent(original.calendarId, startedAt)
						? original
						: item
				),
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
		const item = parseCalendarItem(JSON.stringify(payload));
		if (!isCurrent(item.calendarId, startedAt))
			throw new Error(
				'Connection changed while creating. Reload the calendar.'
			);
		state.update((current) => ({
			...current,
			items: mergeItemsById(current.items, [item]),
			error: null,
			notice: null
		}));
		return item;
	}

	async function remove(itemId: string): Promise<void> {
		const startedAt = generation;
		let original: CalendarItem | undefined;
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
			const response = await fetcher(
				`/api/items/${encodeURIComponent(itemId)}`,
				{
					method: 'DELETE'
				}
			);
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

	return { state, load, create, update, remove, pruneCalendars };
}
