import { tick } from 'svelte';
import { Temporal } from 'temporal-polyfill';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { toDisplayZone } from './time.js';
import type { Calendar, CalendarItem, ItemPatch, PlainDate } from './types.js';
import type { createEditorState } from './editor-state.svelte.js';

export interface SearchHost {
	readonly showGrid: boolean;
	readonly displayZone: string;
	readonly calendars: Calendar[];
	readonly editor: Pick<
		ReturnType<typeof createEditorState>,
		'editorOpen' | 'closeEditor' | 'openTask'
	>;
	findTask(itemId: string): CalendarItem | undefined;
	findItem(itemId: string): CalendarItem | undefined;
	setCalendarVisibility(ids: string[], visible: boolean): void;
	/** Moves the grid to the date so the result's block renders. */
	focusDate(date: PlainDate): void;
	/** Keeps the range-change scroll from moving the result out of view. */
	suppressInitialScroll(): void;
	updateItem(item: CalendarItem, patch: ItemPatch): Promise<CalendarItem>;
}

/** Opens the search dialog and navigates from a chosen result to its entry. */
export function createSearchNavigation(host: SearchHost) {
	let searchOpen = $state(false);

	function openSearch(): void {
		if (!host.showGrid || searchOpen) return;
		searchOpen = true;
	}

	function closeSearch(): void {
		if (!searchOpen) return;
		searchOpen = false;
		void tick().then(() =>
			document
				.querySelector<HTMLButtonElement>('button[aria-label="Search entries"]')
				?.focus()
		);
	}

	/** Resolves with the first element matching `selector` within `timeoutMs`. */
	function waitForElement(
		selector: string,
		timeoutMs = 4000
	): Promise<HTMLElement | null> {
		return new Promise((resolve) => {
			const deadline = performance.now() + timeoutMs;
			const check = () => {
				const element = document.querySelector<HTMLElement>(selector);
				if (element) resolve(element);
				else if (performance.now() > deadline) resolve(null);
				else requestAnimationFrame(check);
			};
			check();
		});
	}

	async function openSearchResult(item: CalendarItem): Promise<void> {
		closeSearch();
		if (host.editor.editorOpen) host.editor.closeEditor();
		const selector = (attribute: string) =>
			`[${attribute}="${CSS.escape(item.id)}"]`;
		const nextFrame = () =>
			new Promise<void>((done) => requestAnimationFrame(() => done()));
		if (item.start === null) {
			await goto(resolve('/tasks/[view=taskView]', { view: 'inbox' }));
			const row = await waitForElement(selector('data-task-id'));
			if (!row) return;
			row.scrollIntoView({ block: 'center' });
			host.editor.openTask(host.findTask(item.id) ?? item, row);
			return;
		}
		const calendar = host.calendars.find(
			(entry) => entry.id === item.calendarId
		);
		if (calendar && !calendar.visible)
			host.setCalendarVisibility([calendar.id], true);
		host.focusDate(
			item.start instanceof Temporal.PlainDate
				? item.start
				: toDisplayZone(item.start, host.displayZone).toPlainDate()
		);
		const element = await waitForElement(selector('data-item-id'));
		if (!element) return;
		host.suppressInitialScroll();
		await nextFrame();
		element.scrollIntoView({ block: 'center' });
		host.editor.openTask(host.findItem(item.id) ?? item, element);
	}

	function toggleSearchCompletion(item: CalendarItem): Promise<CalendarItem> {
		if (!item.task) throw new Error('Only tasks can be completed');
		return host.updateItem(item, {
			scope: item.recurrence ? 'occurrence' : 'series',
			etag: item.etag,
			status: item.task.status === 'COMPLETED' ? 'NEEDS-ACTION' : 'COMPLETED'
		});
	}

	return {
		get searchOpen() {
			return searchOpen;
		},
		openSearch,
		closeSearch,
		openSearchResult,
		toggleSearchCompletion
	};
}
