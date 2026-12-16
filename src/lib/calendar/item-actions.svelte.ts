import {
	ApiResponseError,
	RecurrenceChangeError,
	applyItemPatch,
	requestItemDelete,
	requestItemPatch
} from './client-store.js';
import { detachesOccurrence, isRecurring } from './recurrence.js';
import type { CalendarItem, ItemPatch } from './types.js';
import type { createEditorState } from './editor-state.svelte.js';
import type { createCalendarState } from './calendar-state.svelte.js';
import type { createItemStore } from './client-store.js';
import type { createTaskStore } from './tasks/store.js';

export interface ItemActionHost {
	readonly itemStore: ReturnType<typeof createItemStore>;
	readonly taskStore: ReturnType<typeof createTaskStore>;
	readonly calendarState: Pick<
		ReturnType<typeof createCalendarState>,
		'stateVersion' | 'isCurrent'
	>;
	readonly editor: Pick<
		ReturnType<typeof createEditorState>,
		'selectedItem' | 'scopeDialog' | 'editorOpen' | 'chooseRecurrenceScope'
	>;
	/** Reloads the visible grid range, replacing cached items. */
	reloadVisibleItems(): Promise<void>;
	notify(message: string): void;
}

/**
 * Writes that must keep the grid and task views in step: patching, deleting,
 * and completing items, plus the refresh that recurring changes require.
 */
export function createItemActions(host: ItemActionHost) {
	let historyVersion = $state(0);
	let recurrenceRefreshError = $state<string | null>(null);
	async function refreshRecurringViews(
		failureMessage = 'Saved on the provider, but refreshing occurrences failed'
	): Promise<void> {
		const results = await Promise.allSettled([
			host.reloadVisibleItems(),
			host.taskStore.load()
		]);
		const failed = results.filter((result) => result.status === 'rejected');
		if (results[1].status === 'fulfilled') historyVersion += 1;
		recurrenceRefreshError = failed.length
			? `${failureMessage}: ${failed.map((result) => (result.status === 'rejected' && result.reason instanceof Error ? result.reason.message : 'Refresh failed')).join('; ')}`
			: null;
	}

	/**
	 * Saves a patch through whichever stores hold the item, so the grid and the
	 * task views stay in step. Tasks outside the loaded grid range or without
	 * dates only live in the task store.
	 */
	async function updateItem(
		original: CalendarItem,
		patch: ItemPatch
	): Promise<CalendarItem> {
		const startedAt = host.calendarState.stateVersion;
		const isCurrent = (calendarId: string) =>
			host.calendarState.isCurrent(calendarId, startedAt);
		const tracked = original.task !== null;
		if (tracked) host.taskStore.upsertLocal(applyItemPatch(original, patch));
		try {
			let saved: CalendarItem;
			if (host.itemStore.has(original.id)) {
				saved = await host.itemStore.update(original.id, patch);
			} else {
				saved = await requestItemPatch(
					fetch,
					original.id,
					patch,
					original.etag
				);
				if (!isCurrent(original.calendarId) || !isCurrent(saved.calendarId))
					throw new Error(
						'Connection changed while saving. Reload the calendar.'
					);
				host.itemStore.upsertLocal(saved);
			}
			if (!isCurrent(original.calendarId) || !isCurrent(saved.calendarId))
				throw new Error(
					'Connection changed while saving. Reload the calendar.'
				);
			if (saved.id !== original.id) {
				host.itemStore.removeLocal(original.id);
				host.taskStore.removeLocal(original.id);
			}
			if (tracked || saved.task) host.taskStore.upsertLocal(saved);
			if (isRecurring(original) || isRecurring(saved))
				await refreshRecurringViews();
			return saved;
		} catch (error) {
			if (tracked && isCurrent(original.calendarId))
				host.taskStore.upsertLocal(original);
			if (
				isRecurring(original) &&
				detachesOccurrence(patch) &&
				!(error instanceof RecurrenceChangeError)
			)
				await refreshRecurringViews(
					'Refreshing after the failed occurrence edit failed'
				);
			if (!host.itemStore.has(original.id)) {
				host.notify(
					error instanceof Error ? error.message : 'Could not save entry'
				);
			}
			if (error instanceof ApiResponseError && error.conflict) {
				void host.taskStore.load().catch(() => undefined);
			}
			throw error;
		}
	}

	async function deleteSelectedItem(): Promise<void> {
		const item = host.editor.selectedItem;
		if (!item) return;
		if (host.editor.scopeDialog) return;
		const scope = isRecurring(item)
			? await host.editor.chooseRecurrenceScope(true)
			: null;
		if (isRecurring(item) && !scope) return;
		const options = {
			...(scope ? { scope } : {}),
			etag: item.etag,
			seriesEtag: item.seriesEtag
		};
		const task = host.taskStore.find(item.id);
		const startedAt = host.calendarState.stateVersion;
		if (task) host.taskStore.removeLocal(item.id);
		try {
			if (host.itemStore.has(item.id))
				await host.itemStore.remove(item.id, options);
			else await requestItemDelete(fetch, item.id, options);
			host.editor.editorOpen = false;
			host.editor.selectedItem = null;
			if (isRecurring(item)) await refreshRecurringViews();
		} catch (error) {
			if (task && host.calendarState.isCurrent(item.calendarId, startedAt))
				host.taskStore.upsertLocal(task);
			host.notify(
				error instanceof Error ? error.message : 'Could not delete item'
			);
			if (error instanceof ApiResponseError && error.conflict) {
				void host.taskStore.load().catch(() => undefined);
			}
		}
	}

	async function toggleTaskCompletion(
		item: CalendarItem,
		event?: Event
	): Promise<void> {
		event?.stopPropagation();
		if (!item.task || item.readOnly) return;
		try {
			await updateItem(item, {
				scope: item.recurrence ? 'occurrence' : 'series',
				etag: item.etag,
				status: item.task.status === 'COMPLETED' ? 'NEEDS-ACTION' : 'COMPLETED'
			});
		} catch (error) {
			host.notify(
				error instanceof Error ? error.message : 'Could not update task'
			);
		}
	}

	return {
		get historyVersion() {
			return historyVersion;
		},
		get recurrenceRefreshError() {
			return recurrenceRefreshError;
		},
		bumpHistory() {
			historyVersion += 1;
		},
		refreshRecurringViews,
		updateItem,
		deleteSelectedItem,
		toggleTaskCompletion
	};
}
