import { Temporal } from 'temporal-polyfill';
import { onDestroy } from 'svelte';
import type {
	Calendar,
	CalendarItem,
	DeleteScope,
	EventAvailability,
	EventVisibility,
	InvitationResponse,
	ItemPatch,
	Participant,
	PlainDate,
	RecurrenceRule,
	Reminder,
	ZonedDateTime
} from './types.js';
import type { ItemCreate } from './client-store.js';
import { RecurrenceChangeError } from './client-store.js';
import {
	defaultReminders,
	resolveDefaultEventCalendar,
	resolveDefaultTaskCalendar,
	type GeneralPreferences
} from './preferences.js';
import { isRecurring } from './recurrence.js';
import {
	draftAllDayGeometry as allDayDraftGeometry,
	draftSpan,
	draftTimedGeometry as timedDraftGeometry,
	scheduleError,
	scheduleKey
} from './editor-draft.js';
import {
	allDayEndFromField,
	allDayFieldFromEnd,
	createPayload,
	endForStart,
	eventDetails,
	needsParticipantConfirmation,
	participantsChanged,
	planEntryPatch,
	resolveDestination,
	scheduleDuration,
	scheduleStrings,
	type EditorSnapshot
} from './editor-save.js';
import { minutesFromLocalMidnight, snapToStep, toDisplayZone } from './time.js';
import type { PointerPreview } from './interaction/grid-gestures.svelte.js';

/** The editable fields of the entry being created or changed. */
export interface EditorDraft {
	title: string;
	location: string;
	description: string;
	availability: EventAvailability;
	visibility: EventVisibility;
	timeZone: string;
	recurrence: RecurrenceRule | null;
	reminders: Reminder[];
	participants: Participant[];
	start: string;
	end: string;
	allDay: boolean;
	calendarId: string;
	kind: 'event' | 'task';
	completed: boolean;
}

/** What the entry editor reads from and asks of the calendar shell. */
export interface EditorHost {
	readonly calendars: Calendar[];
	readonly displayZone: string;
	readonly snapMinutes: number;
	readonly now: ZonedDateTime;
	readonly preferences: GeneralPreferences;
	/** First date of the visible range and how many days it shows. */
	readonly visibleStart: PlainDate;
	readonly dayCount: number;
	zonedStartOfDay(date: PlainDate): ZonedDateTime;
	closeNarrowSidebar(): void;
	consumeSuppressedClick(): boolean;
	updateItem(original: CalendarItem, patch: ItemPatch): Promise<CalendarItem>;
	refreshRecurringViews(): Promise<void>;
	createItem(draft: ItemCreate): Promise<CalendarItem>;
	upsertTask(item: CalendarItem): void;
}

/**
 * Owns the entry editor: which item is open, every field's draft value, the
 * draft ghost geometry, recurrence-scope confirmation, and saving. Item
 * persistence and list refreshes stay with the host.
 */
export function createEditorState(host: EditorHost) {
	let selectedItem = $state<CalendarItem | null>(null);
	let editorAnchor = $state<HTMLElement | null>(null);
	const draft = $state<EditorDraft>({
		title: '',
		location: '',
		description: '',
		availability: 'busy',
		visibility: 'default',
		timeZone: 'UTC',
		recurrence: null,
		reminders: [],
		participants: [],
		start: '',
		end: '',
		allDay: false,
		calendarId: '',
		kind: 'event',
		completed: false
	});
	let editorOpen = $state(false);
	let editorPreview = $state<{
		title: string;
		location: string | null;
		description: string | null;
		calendarId: string;
		allDay: boolean;
		start: string;
		end: string;
	} | null>(null);
	/** Schedule of the item being edited when it was opened. */
	let editorOriginalSchedule = $state<string | null>(null);
	let editorOriginalTimes: { start: string; end: string } | null = null;
	let scopeDialog = $state<{
		deleting: boolean;
		seriesOnly: boolean;
		affected: string[] | null;
	} | null>(null);
	let resolveScope: ((scope: DeleteScope | null) => void) | null = null;
	/** Duration kept while a task's start is cleared, restored when a start is entered again. */
	let editorPendingDuration: { minutes?: number; days?: number } | null = null;
	/** A task with no start is undated; events always need a start. */
	const editorUndated = $derived(draft.kind === 'task' && draft.start === '');
	let editorError = $state<string | null>(null);
	let editorDateError = $state<string | null>(null);

	function openItem(item: CalendarItem, event?: Event): void {
		if (host.consumeSuppressedClick()) {
			event?.preventDefault();
			event?.stopPropagation();
			return;
		}
		event?.stopPropagation();
		host.closeNarrowSidebar();
		selectedItem = item;
		editorAnchor =
			event?.currentTarget instanceof HTMLElement ? event.currentTarget : null;
		draft.title = item.title;
		draft.location = item.location ?? '';
		draft.description = item.description ?? '';
		draft.availability = item.availability ?? 'busy';
		draft.visibility = item.visibility ?? 'default';
		const calendar = host.calendars.find(
			(entry) => entry.id === item.calendarId
		);
		draft.timeZone =
			calendar?.capabilities?.timeZone === 'read-write'
				? (item.timeZone ??
					(item.start instanceof Temporal.ZonedDateTime
						? item.start.timeZoneId
						: host.displayZone))
				: host.displayZone;
		draft.recurrence = item.recurrenceRule ?? null;
		draft.reminders = item.reminders ?? [];
		draft.participants = item.participants ?? [];
		draft.allDay = item.allDay;
		editorPendingDuration = null;
		if (item.start === null || item.end === null) {
			draft.start = '';
			draft.end = '';
		} else {
			draft.start = item.allDay
				? (item.start as PlainDate).toString()
				: toDisplayZone(item.start as ZonedDateTime, draft.timeZone)
						.toPlainDateTime()
						.toString()
						.slice(0, 16);
			draft.end = item.allDay
				? allDayFieldFromEnd(item.end as PlainDate)
				: toDisplayZone(item.end as ZonedDateTime, draft.timeZone)
						.toPlainDateTime()
						.toString()
						.slice(0, 16);
		}
		draft.calendarId = item.calendarId;
		draft.kind = item.kind;
		draft.completed = item.task?.status === 'COMPLETED';
		editorError = null;
		editorOpen = true;
		updateEditorPreview();
		editorOriginalSchedule = scheduleKey(editorPreview);
		editorOriginalTimes = editorPreview
			? {
					start: draft.allDay
						? editorPreview.start
						: Temporal.PlainDateTime.from(editorPreview.start)
								.toZonedDateTime(draft.timeZone)
								.toString(),
					end: draft.allDay
						? editorPreview.end
						: Temporal.PlainDateTime.from(editorPreview.end)
								.toZonedDateTime(draft.timeZone)
								.toString()
				}
			: null;
	}

	function openTask(item: CalendarItem, anchor: HTMLElement): void {
		host.closeNarrowSidebar();
		openItem(item);
		editorAnchor = anchor;
	}

	/** Fills the editor's time fields from a date when the schedule is empty. */
	function setDefaultEditorTimes(date: PlainDate): void {
		if (draft.allDay) {
			draft.start = date.toString();
			draft.end = date.toString();
			return;
		}
		const start = date.toZonedDateTime({
			timeZone: draft.timeZone,
			plainTime: '09:00'
		});
		draft.start = start.toPlainDateTime().toString().slice(0, 16);
		draft.end = start
			.add({ minutes: Math.max(30, host.snapMinutes) })
			.toPlainDateTime()
			.toString()
			.slice(0, 16);
	}

	/** Clears every field for a new entry; callers then set the schedule. */
	function startDraft(
		anchor: HTMLElement | null,
		allDay: boolean,
		title = '',
		calendarId = writableCalendarId()
	): void {
		selectedItem = null;
		editorAnchor = anchor;
		draft.allDay = allDay;
		editorPendingDuration = null;
		draft.kind = 'event';
		draft.completed = false;
		draft.title = title;
		draft.location = '';
		draft.description = '';
		draft.availability = 'busy';
		draft.visibility = 'default';
		draft.timeZone = host.displayZone;
		draft.recurrence = null;
		draft.reminders = [];
		draft.participants = [];
		draft.calendarId = calendarId;
		applyRememberedDraftKind();
		applyDraftReminderDefault();
	}

	function openDraft(
		date = host.now.toPlainDate(),
		minute?: number,
		allDay = false,
		anchor: HTMLElement | null = null
	): void {
		startDraft(anchor, allDay);
		if (allDay) {
			draft.start = date.toString();
			draft.end = date.toString();
		} else {
			const startMinute =
				minute ??
				snapToStep(minutesFromLocalMidnight(host.now), host.snapMinutes);
			const start = date
				.toPlainDateTime('00:00')
				.add({ minutes: startMinute })
				.toZonedDateTime(host.displayZone);
			draft.start = start.toPlainDateTime().toString().slice(0, 16);
			draft.end = start
				.add({ minutes: Math.max(30, host.snapMinutes) })
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
		}
		editorError = null;
		editorOpen = true;
		updateEditorPreview();
	}

	function closeEditor(): void {
		editorOpen = false;
		selectedItem = null;
		editorAnchor = null;
	}

	function changeEditorKind(kind: 'event' | 'task'): void {
		const previousDefault = defaultReminders(
			host.preferences,
			draft.kind,
			host.calendars.find((calendar) => calendar.id === draft.calendarId),
			!editorUndated
		);
		const wasUndated = editorUndated;
		draft.kind = kind;
		// An event always needs a schedule, so an undated task's empty fields are filled.
		if (kind === 'event' && wasUndated)
			setDefaultEditorTimes(host.now.toPlainDate());
		const supportsKind = (calendar: Calendar) =>
			kind === 'event' ? calendar.supports.events : calendar.supports.tasks;
		const current = host.calendars.find(
			(calendar) =>
				calendar.id === draft.calendarId &&
				!calendar.readOnly &&
				supportsKind(calendar)
		);
		const compatible =
			current ??
			host.calendars.find(
				(calendar) => !calendar.readOnly && supportsKind(calendar)
			);
		if (!compatible) {
			editorError = `No writable calendar supports ${kind}s.`;
			return;
		}
		draft.calendarId = compatible.id;
		editorError = null;
		if (!selectedItem) rememberDraftKind(kind);
		applyDraftReminderDefault(previousDefault);
		updateEditorPreview();
	}

	function updateEditorPreview(): void {
		if (editorUndated) {
			editorPreview = null;
			editorDateError =
				draft.recurrence !== null || (selectedItem?.recurrence ?? null) !== null
					? 'A repeating task needs a start date.'
					: null;
			return;
		}
		editorDateError = scheduleError(draft.start, draft.end, draft.allDay);
		if (editorDateError) return;
		// The preview uses the item's exclusive all-day end, like the grid.
		editorPreview = {
			title: draft.title,
			location: draft.location || null,
			description: draft.description || null,
			calendarId: draft.calendarId,
			allDay: draft.allDay,
			start: draft.start,
			end: draft.allDay ? allDayEndFromField(draft.end) : draft.end
		};
	}

	function changeEditorTitle(value: string): void {
		draft.title = value;
		updateEditorPreview();
	}

	function changeEditorCalendar(value: string): void {
		draft.calendarId = value;
		applyDraftReminderDefault();
		updateEditorPreview();
	}

	/** Length of the current schedule, or null when it is empty or invalid. */
	function editorDuration(
		start: string,
		end: string
	): { minutes?: number; days?: number } | null {
		return scheduleDuration(start, end, draft.allDay);
	}

	/** Moves the end with the start so the entry keeps its duration. */
	function changeEditorStart(value: string): void {
		const duration =
			editorDuration(draft.start, draft.end) ?? editorPendingDuration;
		const wasEmpty = draft.start === '';
		draft.start = value;
		if (value === '') {
			if (draft.kind === 'task') {
				editorPendingDuration = duration;
				draft.end = '';
				draft.reminders = [];
			}
			updateEditorPreview();
			return;
		}
		const end = endForStart(value, duration, draft.allDay, host.snapMinutes);
		if (end !== null) {
			draft.end = end;
			editorPendingDuration = null;
			if (wasEmpty) applyDraftReminderDefault();
		}
		updateEditorPreview();
	}

	function changeEditorEnd(value: string): void {
		draft.end = value;
		updateEditorPreview();
	}

	/** An existing item only needs a ghost once its schedule or calendar moves. */
	function draftGhostVisible(): boolean {
		return (
			!selectedItem || scheduleKey(editorPreview) !== editorOriginalSchedule
		);
	}

	function draftAllDayGeometry() {
		if (!editorOpen || !draftGhostVisible()) return null;
		return allDayDraftGeometry(
			draftSpan(editorPreview, draft.timeZone, host.displayZone),
			host.visibleStart,
			host.dayCount
		);
	}

	function draftTimedGeometry(date: PlainDate) {
		if (
			!editorOpen ||
			!editorPreview ||
			editorPreview.allDay ||
			!draftGhostVisible() ||
			draftSpan(editorPreview, draft.timeZone, host.displayZone)
		)
			return null;
		return timedDraftGeometry(
			editorPreview,
			date,
			draft.timeZone,
			host.displayZone,
			host.snapMinutes,
			host.zonedStartOfDay
		);
	}

	/** Applies the default reminder to a draft that has none of its own yet. */
	function applyDraftReminderDefault(previousDefault: Reminder[] = []): void {
		if (selectedItem) return;
		if (
			draft.reminders.length &&
			JSON.stringify(draft.reminders) !== JSON.stringify(previousDefault)
		)
			return;
		draft.reminders = defaultReminders(
			host.preferences,
			draft.kind,
			host.calendars.find((calendar) => calendar.id === draft.calendarId),
			!editorUndated
		);
	}

	function writableCalendarId(): string {
		return (
			resolveDefaultEventCalendar(
				host.calendars.filter((calendar) => calendar.visible),
				host.preferences.defaultEventCalendarId
			)?.id ?? ''
		);
	}

	const DRAFT_KIND_KEY = 'zkoyomi.draftKind';

	function rememberDraftKind(kind: 'event' | 'task'): void {
		try {
			localStorage.setItem(DRAFT_KIND_KEY, kind);
		} catch {
			// Remembering the draft type is best effort.
		}
	}

	/** Starts a new draft as a task when that was the last choice and a task list can take it. */
	function applyRememberedDraftKind(): void {
		let remembered: string | null;
		try {
			remembered = localStorage.getItem(DRAFT_KIND_KEY);
		} catch {
			return;
		}
		if (remembered !== 'task') return;
		const destination = resolveDefaultTaskCalendar(
			host.calendars,
			host.preferences.defaultTaskCalendarId ?? draft.calendarId
		);
		if (!destination) return;
		draft.kind = 'task';
		draft.calendarId = destination.id;
	}

	function changeEditorAllDay(allDay: boolean): void {
		if (draft.allDay === allDay) return;
		if (editorUndated) {
			draft.allDay = allDay;
			editorPendingDuration = null;
			updateEditorPreview();
			return;
		}
		if (allDay) {
			const start = Temporal.PlainDateTime.from(draft.start);
			const end = Temporal.PlainDateTime.from(draft.end);
			// An end exactly at midnight does not cover that date.
			const lastDate = end.subtract({ nanoseconds: 1 }).toPlainDate();
			draft.start = start.toPlainDate().toString();
			draft.end =
				Temporal.PlainDate.compare(lastDate, start.toPlainDate()) < 0
					? draft.start
					: lastDate.toString();
		} else {
			const startDate = Temporal.PlainDate.from(draft.start);
			const start = startDate.toZonedDateTime({
				timeZone: host.displayZone,
				plainTime: '09:00'
			});
			draft.start = start.toPlainDateTime().toString().slice(0, 16);
			draft.end = start
				.add({ minutes: Math.max(30, host.snapMinutes) })
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
		}
		draft.allDay = allDay;
		updateEditorPreview();
	}

	function changeEditorTimeZone(timeZone: string): void {
		if (draft.allDay) {
			draft.timeZone = timeZone;
			updateEditorPreview();
			return;
		}
		try {
			Temporal.Now.zonedDateTimeISO(timeZone);
			const start = Temporal.ZonedDateTime.from(
				`${draft.start}[${draft.timeZone}]`
			);
			const end = Temporal.ZonedDateTime.from(
				`${draft.end}[${draft.timeZone}]`
			);
			draft.start = start
				.withTimeZone(timeZone)
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
			draft.end = end
				.withTimeZone(timeZone)
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
			draft.timeZone = timeZone;
			updateEditorPreview();
		} catch {
			editorError = 'Choose a valid time zone.';
		}
	}

	function chooseRecurrenceScope(
		deleting: boolean,
		seriesOnly = false,
		affected: string[] | null = null
	): Promise<DeleteScope | null> {
		if (resolveScope)
			throw new Error('A recurrence action is already awaiting confirmation');
		scopeDialog = { deleting, seriesOnly, affected };
		return new Promise((resolve) => {
			resolveScope = resolve;
		});
	}

	function finishRecurrenceScope(scope: DeleteScope | null): void {
		const resolve = resolveScope;
		resolveScope = null;
		scopeDialog = null;
		resolve?.(scope);
	}
	onDestroy(() => resolveScope?.(null));

	/** Records the signed-in attendee's answer to a Google invitation. */
	async function respondToInvitation(
		response: InvitationResponse
	): Promise<void> {
		const original = selectedItem;
		if (!original || scopeDialog) return;
		editorError = null;
		try {
			let scope: 'series' | 'occurrence' = 'series';
			if (isRecurring(original)) {
				const chosen = await chooseRecurrenceScope(false);
				if (!chosen || chosen === 'future') return;
				scope = chosen;
			}
			const saved = await host.updateItem(original, {
				scope,
				etag: original.etag,
				seriesEtag: original.seriesEtag,
				responseStatus: response
			});
			if (selectedItem === original) {
				selectedItem = saved;
				draft.participants = saved.participants ?? [];
			}
		} catch (error) {
			editorError =
				error instanceof Error ? error.message : 'Could not send the response';
		}
	}

	function editorSnapshot(): EditorSnapshot {
		return { ...draft, undated: editorUndated };
	}

	async function saveEntry(): Promise<void> {
		if (scopeDialog) return;
		editorError = null;
		try {
			updateEditorPreview();
			if (editorDateError) throw new Error(editorDateError);
			const snapshot = editorSnapshot();
			const destination = resolveDestination(host.calendars, snapshot);
			const schedule = scheduleStrings(snapshot);
			const details = eventDetails(snapshot, destination);
			const changedParticipants = participantsChanged(snapshot, selectedItem);
			if (
				needsParticipantConfirmation(snapshot, destination, changedParticipants)
			) {
				const confirmed = window.confirm(
					'Participant changes may send invitations or updates through this provider. Continue and notify participants?'
				);
				if (!confirmed) return;
			}
			if (selectedItem) {
				let original = selectedItem;
				const plan = planEntryPatch(
					snapshot,
					original,
					destination,
					host.displayZone,
					editorOriginalTimes,
					schedule,
					details,
					changedParticipants
				);
				const { patch } = plan;
				if (plan.completingOccurrence) {
					patch.scope = 'occurrence';
					patch.status = 'COMPLETED';
				} else if (isRecurring(original) && plan.fieldsChanged) {
					const scope = await chooseRecurrenceScope(
						false,
						plan.repeatChanged || Boolean(patch.calendarId)
					);
					if (!scope || scope === 'future') return;
					patch.scope = scope;
				}
				if (plan.completionChanged && !plan.completingOccurrence) {
					original = await host.updateItem(original, {
						scope: isRecurring(original) ? 'occurrence' : 'series',
						etag: original.etag,
						status: draft.completed ? 'COMPLETED' : 'NEEDS-ACTION'
					});
					selectedItem = original;
					patch.etag = original.etag;
				}
				if (plan.fieldsChanged || plan.completingOccurrence) {
					try {
						await host.updateItem(original, patch);
					} catch (error) {
						if (!(error instanceof RecurrenceChangeError)) throw error;
						if (
							!(await chooseRecurrenceScope(
								false,
								true,
								error.affectedOccurrences
							))
						)
							return;
						await host.updateItem(original, {
							...patch,
							confirmRecurrenceChange: true
						});
					}
				}
			} else {
				const created = await host.createItem(
					createPayload(
						snapshot,
						destination,
						schedule,
						details,
						changedParticipants
					)
				);
				host.upsertTask(created);
				rememberDraftKind(draft.kind);
				if (isRecurring(created)) await host.refreshRecurringViews();
				if (created.task && draft.completed)
					await host.updateItem(created, {
						scope: isRecurring(created) ? 'occurrence' : 'series',
						etag: created.etag,
						status: 'COMPLETED'
					});
			}
			editorOpen = false;
			selectedItem = null;
			editorAnchor = null;
		} catch (error) {
			editorError =
				error instanceof Error ? error.message : 'Could not save entry';
		}
	}

	function createPointerDraft(values: PointerPreview): void {
		startDraft(null, values.allDay, values.title, values.calendarId);
		draft.start = values.allDay
			? values.start
			: Temporal.ZonedDateTime.from(values.start)
					.withTimeZone(host.displayZone)
					.toPlainDateTime()
					.toString()
					.slice(0, 16);
		draft.end = values.allDay
			? allDayFieldFromEnd(values.end)
			: Temporal.ZonedDateTime.from(values.end)
					.withTimeZone(host.displayZone)
					.toPlainDateTime()
					.toString()
					.slice(0, 16);
		editorError = null;
		editorOpen = true;
		updateEditorPreview();
	}

	return {
		draft,
		get selectedItem() {
			return selectedItem;
		},
		set selectedItem(value) {
			selectedItem = value;
		},
		get editorAnchor() {
			return editorAnchor;
		},
		set editorAnchor(value) {
			editorAnchor = value;
		},
		get editorOpen() {
			return editorOpen;
		},
		set editorOpen(value) {
			editorOpen = value;
		},
		get editorPreview() {
			return editorPreview;
		},
		get editorUndated() {
			return editorUndated;
		},
		get editorError() {
			return editorError;
		},
		set editorError(value) {
			editorError = value;
		},
		get editorDateError() {
			return editorDateError;
		},
		get scopeDialog() {
			return scopeDialog;
		},
		openItem,
		openTask,
		openDraft,
		closeEditor,
		changeEditorKind,
		updateEditorPreview,
		changeEditorTitle,
		changeEditorCalendar,
		changeEditorStart,
		changeEditorEnd,
		changeEditorAllDay,
		changeEditorTimeZone,
		draftGhostVisible,
		draftAllDayGeometry,
		draftTimedGeometry,
		writableCalendarId,
		applyDraftReminderDefault,
		rememberDraftKind,
		chooseRecurrenceScope,
		finishRecurrenceScope,
		respondToInvitation,
		saveEntry,
		createPointerDraft
	};
}
