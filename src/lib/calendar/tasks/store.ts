import { get, writable } from 'svelte/store';
import { Temporal } from 'temporal-polyfill';
import type { CalendarItem } from '../types.js';
import {
	parseItems,
	responseErrorMessage,
	type FetchLike
} from '../client-store.js';
import { COMPLETED_PAGE_SIZE, completionKey } from './history.js';

export interface TaskStoreState {
	tasks: CalendarItem[];
	loading: boolean;
	/** Whether a snapshot has loaded at least once. */
	loaded: boolean;
	error: string | null;
}

export interface CompletedCursor {
	before: Temporal.Instant;
	beforeId: string | null;
}

/** The cursor that continues completed history after `item`. */
export function cursorAfter(item: CalendarItem): CompletedCursor {
	return { before: completionKey(item), beforeId: item.id };
}

/**
 * Holds the task snapshot from `/api/tasks`. Writes go through the shell's
 * shared mutation path, which updates this store with `upsertLocal`.
 */
export function createTaskStore(fetcher: FetchLike = fetch) {
	const state = writable<TaskStoreState>({
		tasks: [],
		loading: false,
		loaded: false,
		error: null
	});
	let loadVersion = 0;
	let localVersion = 0;
	let pruneVersion = 0;

	async function load(): Promise<void> {
		const startedAt = ++loadVersion;
		const startedLocal = localVersion;
		state.update((current) => ({ ...current, loading: true, error: null }));
		try {
			const response = await fetcher('/api/tasks');
			let payload: unknown;
			try {
				payload = await response.json();
			} catch (error) {
				throw new Error('Tasks API returned invalid JSON', { cause: error });
			}
			if (!response.ok)
				throw new Error(
					responseErrorMessage(payload, response.status, 'Could not load tasks')
				);
			const tasks = parseItems(payload).filter((item) => item.task !== null);
			if (startedAt !== loadVersion) return;
			// A local write landed mid-flight; this snapshot may predate it.
			if (startedLocal !== localVersion) return load();
			state.set({ tasks, loading: false, loaded: true, error: null });
		} catch (error) {
			if (startedAt !== loadVersion) return;
			state.update((current) => ({
				...current,
				loading: false,
				error: error instanceof Error ? error.message : 'Could not load tasks'
			}));
			throw error;
		}
	}

	function upsertLocal(item: CalendarItem): void {
		localVersion += 1;
		state.update((current) => {
			const rest = current.tasks.filter((task) => task.id !== item.id);
			if (item.task === null) return { ...current, tasks: rest };
			const index = current.tasks.findIndex((task) => task.id === item.id);
			if (index === -1) return { ...current, tasks: [...rest, item] };
			const tasks = [...current.tasks];
			tasks[index] = item;
			return { ...current, tasks };
		});
	}

	function removeLocal(itemId: string): void {
		localVersion += 1;
		state.update((current) => ({
			...current,
			tasks: current.tasks.filter((task) => task.id !== itemId)
		}));
	}

	function find(itemId: string): CalendarItem | undefined {
		return get(state).tasks.find((task) => task.id === itemId);
	}

	/** Drops tasks from calendars whose connection changed. */
	function pruneCalendars(calendarIds: ReadonlySet<string>): void {
		loadVersion += 1;
		pruneVersion += 1;
		state.update((current) => ({
			...current,
			loading: false,
			tasks: current.tasks.filter((task) => !calendarIds.has(task.calendarId))
		}));
	}

	/** Loads one older page of a calendar's completed tasks. */
	async function loadCompleted(
		calendarId: string,
		cursor: CompletedCursor,
		limit = COMPLETED_PAGE_SIZE
	): Promise<CalendarItem[]> {
		const startedAt = pruneVersion;
		const params = new URLSearchParams({
			calendarId,
			before: cursor.before.toString(),
			limit: String(limit)
		});
		if (cursor.beforeId !== null) params.set('beforeId', cursor.beforeId);
		const response = await fetcher(`/api/tasks/completed?${params}`);
		let payload: unknown;
		try {
			payload = await response.json();
		} catch (error) {
			throw new Error('Completed tasks API returned invalid JSON', {
				cause: error
			});
		}
		if (!response.ok)
			throw new Error(
				responseErrorMessage(
					payload,
					response.status,
					'Could not load completed tasks'
				)
			);
		if (startedAt !== pruneVersion)
			throw new Error('Task history changed. Reload the task list.');
		return parseItems(payload);
	}

	return {
		state,
		load,
		upsertLocal,
		removeLocal,
		find,
		pruneCalendars,
		loadCompleted
	};
}

export type TaskStore = ReturnType<typeof createTaskStore>;
