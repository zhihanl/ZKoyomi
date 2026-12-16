import { tick } from 'svelte';
import { Temporal } from 'temporal-polyfill';
import { isRecurring } from './recurrence.js';
import { quickAddPlaceholder } from './quick-add.js';
import type { ItemCreate } from './client-store.js';
import type { createTaskStore } from './tasks/store.js';
import type { Calendar, CalendarItem, Instant, PlainDate } from './types.js';

export interface AddSheetHost {
	readonly tasksMode: boolean;
	readonly currentTaskView: string | null;
	readonly calendars: Calendar[];
	readonly defaultTaskCalendar: Calendar | null;
	readonly clockNow: Instant;
	readonly displayZone: string;
	/** The grid's focused date; set when a created entry lands on another day. */
	focusDate: PlainDate;
	readonly taskStore: Pick<
		ReturnType<typeof createTaskStore>,
		'upsertLocal' | 'removeLocal'
	>;
	writableCalendarId(): string;
	createItem(request: ItemCreate): Promise<CalendarItem>;
	refreshRecurringViews(): Promise<void>;
}

/** The narrow-screen add sheet and the quick-add it submits. */
export function createAddSheet(host: AddSheetHost) {
	let addSheetOpen = $state(false);

	/** Focuses a task view's quick-add field, or opens the sheet when none is offered. */
	function focusQuickAdd(): void {
		const field = document.querySelector<HTMLElement>('[data-quick-add]');
		if (field) field.focus();
		else openAddSheet();
	}

	/** Where the mobile add sheet sends entries: the task view's destination, or an event on the focused date. */
	const addSheetDefaults = $derived.by(() => {
		if (host.tasksMode) {
			const view = host.currentTaskView;
			const viewed =
				view?.startsWith('calendar:') === true
					? (host.calendars.find((calendar) => calendar.id === view.slice(9)) ??
						null)
					: null;
			const destination =
				viewed && !viewed.readOnly ? viewed : host.defaultTaskCalendar;
			const today = host.clockNow
				.toZonedDateTimeISO(host.displayZone)
				.toPlainDate();
			return {
				kind: 'task' as const,
				calendarId: destination?.id ?? null,
				date:
					host.currentTaskView === 'today'
						? today
						: host.currentTaskView === 'tomorrow'
							? today.add({ days: 1 })
							: null
			};
		}
		return {
			kind: 'event' as const,
			calendarId: host.writableCalendarId() || null,
			date: host.focusDate
		};
	});

	let addSheetReturnFocus: HTMLElement | null = null;

	function openAddSheet(): void {
		if (addSheetOpen) return;
		addSheetReturnFocus =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		addSheetOpen = true;
	}

	function closeAddSheet(): void {
		addSheetOpen = false;
		void tick().then(() => {
			const dockButton = document.querySelector<HTMLButtonElement>(
				'.dock [aria-label="Add entry"]'
			);
			(dockButton ?? addSheetReturnFocus)?.focus();
			addSheetReturnFocus = null;
		});
	}

	function handleAddSheetCreated(created: CalendarItem): void {
		if (!host.tasksMode && created.start) {
			const date =
				created.start instanceof Temporal.PlainDate
					? created.start
					: created.start.withTimeZone(host.displayZone).toPlainDate();
			if (!date.equals(host.focusDate)) host.focusDate = date;
		}
		closeAddSheet();
	}

	/** Creates a quick entry; tasks appear immediately as a pending placeholder. */
	async function quickAdd(request: ItemCreate): Promise<CalendarItem> {
		const placeholder = quickAddPlaceholder(request);
		if (placeholder) host.taskStore.upsertLocal(placeholder);
		try {
			const created = await host.createItem(request);
			host.taskStore.upsertLocal(created);
			if (isRecurring(created)) await host.refreshRecurringViews();
			return created;
		} finally {
			if (placeholder) host.taskStore.removeLocal(placeholder.id);
		}
	}

	return {
		get open() {
			return addSheetOpen;
		},
		get defaults() {
			return addSheetDefaults;
		},
		focusQuickAdd,
		openAddSheet,
		closeAddSheet,
		handleAddSheetCreated,
		quickAdd
	};
}
