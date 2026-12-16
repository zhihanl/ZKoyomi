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
import { isRecurring, sameRecurrenceRule } from './recurrence.js';
import { allDaySpan } from './grid/index.js';
import { minutesFromLocalMidnight, snapToStep, toDisplayZone } from './time.js';
import type { PointerPreview } from './interaction/grid-gestures.svelte.js';

/** The gap between two editor field values, or null when empty or inverted. */
export function scheduleDuration(
	start: string,
	end: string,
	allDay: boolean
): { minutes?: number; days?: number } | null {
	try {
		if (allDay) {
			const days = Temporal.PlainDate.from(start).until(
				Temporal.PlainDate.from(end)
			).days;
			return days > 0 ? { days } : null;
		}
		const minutes = Temporal.PlainDateTime.from(start)
			.until(Temporal.PlainDateTime.from(end))
			.total({ unit: 'minutes' });
		return minutes > 0 ? { minutes } : null;
	} catch {
		return null;
	}
}

/**
 * The end field value that keeps `duration` after the start changes to
 * `start`, falling back to one day or the default length; null while the
 * start is only partially typed, so the previous end is kept.
 */
export function endForStart(
	start: string,
	duration: { minutes?: number; days?: number } | null,
	allDay: boolean,
	snapMinutes: number
): string | null {
	try {
		if (allDay)
			return Temporal.PlainDate.from(start)
				.add({ days: duration?.days ?? 1 })
				.toString();
		return Temporal.PlainDateTime.from(start)
			.add({ minutes: duration?.minutes ?? Math.max(30, snapMinutes) })
			.toString()
			.slice(0, 16);
	} catch {
		return null;
	}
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
	let editorOpen = $state(false);
	let editorTitle = $state('');
	let editorLocation = $state('');
	let editorDescription = $state('');
	let editorAvailability = $state<EventAvailability>('busy');
	let editorVisibility = $state<EventVisibility>('default');
	let editorTimeZone = $state('UTC');
	let editorRecurrence = $state<RecurrenceRule | null>(null);
	let editorReminders = $state<Reminder[]>([]);
	let editorParticipants = $state<Participant[]>([]);
	let editorStart = $state('');
	let editorEnd = $state('');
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
	let editorAllDay = $state(false);
	/** Duration kept while a task's start is cleared, restored when a start is entered again. */
	let editorPendingDuration: { minutes?: number; days?: number } | null = null;
	let editorCalendarId = $state('');
	let editorKind = $state<'event' | 'task'>('event');
	/** A task with no start is undated; events always need a start. */
	const editorUndated = $derived(editorKind === 'task' && editorStart === '');
	let editorCompleted = $state(false);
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
		editorTitle = item.title;
		editorLocation = item.location ?? '';
		editorDescription = item.description ?? '';
		editorAvailability = item.availability ?? 'busy';
		editorVisibility = item.visibility ?? 'default';
		const calendar = host.calendars.find(
			(entry) => entry.id === item.calendarId
		);
		editorTimeZone =
			calendar?.capabilities?.timeZone === 'read-write'
				? (item.timeZone ??
					(item.start instanceof Temporal.ZonedDateTime
						? item.start.timeZoneId
						: host.displayZone))
				: host.displayZone;
		editorRecurrence = item.recurrenceRule ?? null;
		editorReminders = item.reminders ?? [];
		editorParticipants = item.participants ?? [];
		editorAllDay = item.allDay;
		editorPendingDuration = null;
		if (item.start === null || item.end === null) {
			editorStart = '';
			editorEnd = '';
		} else {
			editorStart = item.allDay
				? (item.start as PlainDate).toString()
				: toDisplayZone(item.start as ZonedDateTime, editorTimeZone)
						.toPlainDateTime()
						.toString()
						.slice(0, 16);
			editorEnd = item.allDay
				? (item.end as PlainDate).toString()
				: toDisplayZone(item.end as ZonedDateTime, editorTimeZone)
						.toPlainDateTime()
						.toString()
						.slice(0, 16);
		}
		editorCalendarId = item.calendarId;
		editorKind = item.kind;
		editorCompleted = item.task?.status === 'COMPLETED';
		editorError = null;
		editorOpen = true;
		updateEditorPreview();
		editorOriginalSchedule = scheduleKey(editorPreview);
		editorOriginalTimes = editorPreview
			? {
					start: editorAllDay
						? editorPreview.start
						: Temporal.PlainDateTime.from(editorPreview.start)
								.toZonedDateTime(editorTimeZone)
								.toString(),
					end: editorAllDay
						? editorPreview.end
						: Temporal.PlainDateTime.from(editorPreview.end)
								.toZonedDateTime(editorTimeZone)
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
		if (editorAllDay) {
			editorStart = date.toString();
			editorEnd = date.add({ days: 1 }).toString();
			return;
		}
		const start = date.toZonedDateTime({
			timeZone: editorTimeZone,
			plainTime: '09:00'
		});
		editorStart = start.toPlainDateTime().toString().slice(0, 16);
		editorEnd = start
			.add({ minutes: Math.max(30, host.snapMinutes) })
			.toPlainDateTime()
			.toString()
			.slice(0, 16);
	}

	function openDraft(
		date = host.now.toPlainDate(),
		minute?: number,
		allDay = false,
		anchor: HTMLElement | null = null
	): void {
		selectedItem = null;
		editorAnchor = anchor;
		editorAllDay = allDay;
		editorPendingDuration = null;
		editorKind = 'event';
		editorCompleted = false;
		editorTitle = '';
		editorLocation = '';
		editorDescription = '';
		editorAvailability = 'busy';
		editorVisibility = 'default';
		editorTimeZone = host.displayZone;
		editorRecurrence = null;
		editorReminders = [];
		editorParticipants = [];
		editorCalendarId = writableCalendarId();
		applyRememberedDraftKind();
		applyDraftReminderDefault();
		if (allDay) {
			editorStart = date.toString();
			editorEnd = date.add({ days: 1 }).toString();
		} else {
			const startMinute =
				minute ??
				snapToStep(minutesFromLocalMidnight(host.now), host.snapMinutes);
			const start = date
				.toPlainDateTime('00:00')
				.add({ minutes: startMinute })
				.toZonedDateTime(host.displayZone);
			editorStart = start.toPlainDateTime().toString().slice(0, 16);
			editorEnd = start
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
			editorKind,
			host.calendars.find((calendar) => calendar.id === editorCalendarId),
			!editorUndated
		);
		const wasUndated = editorUndated;
		editorKind = kind;
		// An event always needs a schedule, so an undated task's empty fields are filled.
		if (kind === 'event' && wasUndated)
			setDefaultEditorTimes(host.now.toPlainDate());
		const supportsKind = (calendar: Calendar) =>
			kind === 'event' ? calendar.supports.events : calendar.supports.tasks;
		const current = host.calendars.find(
			(calendar) =>
				calendar.id === editorCalendarId &&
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
		editorCalendarId = compatible.id;
		editorError = null;
		if (!selectedItem) rememberDraftKind(kind);
		applyDraftReminderDefault(previousDefault);
		updateEditorPreview();
	}

	function updateEditorPreview(): void {
		if (editorUndated) {
			editorPreview = null;
			editorDateError =
				editorRecurrence !== null || (selectedItem?.recurrence ?? null) !== null
					? 'A repeating task needs a start date.'
					: null;
			return;
		}
		try {
			if (editorAllDay) {
				const start = Temporal.PlainDate.from(editorStart);
				const end = Temporal.PlainDate.from(editorEnd);
				if (Temporal.PlainDate.compare(start, end) >= 0) {
					editorDateError = 'End date must be after start date.';
					return;
				}
			} else {
				const start = Temporal.PlainDateTime.from(editorStart);
				const end = Temporal.PlainDateTime.from(editorEnd);
				if (Temporal.PlainDateTime.compare(start, end) >= 0) {
					editorDateError = 'End time must be after start time.';
					return;
				}
			}
			editorDateError = null;
			editorPreview = {
				title: editorTitle,
				location: editorLocation || null,
				description: editorDescription || null,
				calendarId: editorCalendarId,
				allDay: editorAllDay,
				start: editorStart,
				end: editorEnd
			};
		} catch {
			editorDateError = 'Enter a valid start and end date/time.';
		}
	}

	function changeEditorTitle(value: string): void {
		editorTitle = value;
		updateEditorPreview();
	}

	function changeEditorCalendar(value: string): void {
		editorCalendarId = value;
		applyDraftReminderDefault();
		updateEditorPreview();
	}

	/** Length of the current schedule, or null when it is empty or invalid. */
	function editorDuration(
		start: string,
		end: string
	): { minutes?: number; days?: number } | null {
		return scheduleDuration(start, end, editorAllDay);
	}

	/** Moves the end with the start so the entry keeps its duration. */
	function changeEditorStart(value: string): void {
		const duration =
			editorDuration(editorStart, editorEnd) ?? editorPendingDuration;
		const wasEmpty = editorStart === '';
		editorStart = value;
		if (value === '') {
			if (editorKind === 'task') {
				editorPendingDuration = duration;
				editorEnd = '';
				editorReminders = [];
			}
			updateEditorPreview();
			return;
		}
		const end = endForStart(value, duration, editorAllDay, host.snapMinutes);
		if (end !== null) {
			editorEnd = end;
			editorPendingDuration = null;
			if (wasEmpty) applyDraftReminderDefault();
		}
		updateEditorPreview();
	}

	function changeEditorEnd(value: string): void {
		editorEnd = value;
		updateEditorPreview();
	}

	function scheduleKey(
		preview: {
			calendarId: string;
			allDay: boolean;
			start: string;
			end: string;
		} | null
	): string | null {
		if (!preview) return null;
		return [
			preview.calendarId,
			preview.allDay,
			preview.start,
			preview.end
		].join('|');
	}

	/** An existing item only needs a ghost once its schedule or calendar moves. */
	function draftGhostVisible(): boolean {
		return (
			!selectedItem || scheduleKey(editorPreview) !== editorOriginalSchedule
		);
	}

	/** Dates the editor draft occupies in the all-day row, if any. */
	function draftSpan(): { start: PlainDate; end: PlainDate } | null {
		if (!editorPreview) return null;
		try {
			if (editorPreview.allDay) {
				return {
					start: Temporal.PlainDate.from(editorPreview.start),
					end: Temporal.PlainDate.from(editorPreview.end)
				};
			}
			return allDaySpan(
				{
					allDay: false,
					start: Temporal.PlainDateTime.from(editorPreview.start)
						.toZonedDateTime(editorTimeZone)
						.withTimeZone(host.displayZone),
					end: Temporal.PlainDateTime.from(editorPreview.end)
						.toZonedDateTime(editorTimeZone)
						.withTimeZone(host.displayZone)
				},
				host.displayZone
			);
		} catch {
			return null;
		}
	}

	function draftAllDayGeometry() {
		if (!editorOpen || !draftGhostVisible()) return null;
		const span = draftSpan();
		if (!span) return null;
		const visibleStart = host.visibleStart;
		const startDayIndex = Math.max(0, span.start.since(visibleStart).days);
		const endDayIndex = Math.min(
			host.dayCount,
			span.end.since(visibleStart).days
		);
		if (startDayIndex >= endDayIndex) return null;
		return { startDayIndex, endDayIndex };
	}

	function draftTimedGeometry(date: PlainDate) {
		if (
			!editorOpen ||
			!editorPreview ||
			editorPreview.allDay ||
			!draftGhostVisible() ||
			draftSpan()
		)
			return null;
		try {
			const start = Temporal.PlainDateTime.from(editorPreview.start)
				.toZonedDateTime(editorTimeZone)
				.withTimeZone(host.displayZone);
			const end = Temporal.PlainDateTime.from(editorPreview.end)
				.toZonedDateTime(editorTimeZone)
				.withTimeZone(host.displayZone);
			const dayStart = host.zonedStartOfDay(date);
			const dayEnd = host.zonedStartOfDay(date.add({ days: 1 }));
			if (
				Temporal.ZonedDateTime.compare(start, end) >= 0 ||
				Temporal.ZonedDateTime.compare(start, dayEnd) >= 0 ||
				Temporal.ZonedDateTime.compare(end, dayStart) <= 0
			) {
				return null;
			}
			const top =
				Temporal.PlainDate.compare(start.toPlainDate(), date) < 0
					? 0
					: minutesFromLocalMidnight(start);
			const bottom =
				Temporal.PlainDate.compare(end.toPlainDate(), date) > 0
					? 1440
					: minutesFromLocalMidnight(end);
			return { top, height: Math.max(host.snapMinutes, bottom - top) };
		} catch {
			return null;
		}
	}

	/** Applies the default reminder to a draft that has none of its own yet. */
	function applyDraftReminderDefault(previousDefault: Reminder[] = []): void {
		if (selectedItem) return;
		if (
			editorReminders.length &&
			JSON.stringify(editorReminders) !== JSON.stringify(previousDefault)
		)
			return;
		editorReminders = defaultReminders(
			host.preferences,
			editorKind,
			host.calendars.find((calendar) => calendar.id === editorCalendarId),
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
			host.preferences.defaultTaskCalendarId ?? editorCalendarId
		);
		if (!destination) return;
		editorKind = 'task';
		editorCalendarId = destination.id;
	}

	function changeEditorAllDay(allDay: boolean): void {
		if (editorAllDay === allDay) return;
		if (editorUndated) {
			editorAllDay = allDay;
			editorPendingDuration = null;
			updateEditorPreview();
			return;
		}
		if (allDay) {
			const start = Temporal.PlainDateTime.from(editorStart).toPlainDate();
			const end = Temporal.PlainDateTime.from(editorEnd).toPlainDate();
			editorStart = start.toString();
			editorEnd =
				Temporal.PlainDate.compare(end, start) <= 0
					? start.add({ days: 1 }).toString()
					: end.toString();
		} else {
			const startDate = Temporal.PlainDate.from(editorStart);
			const start = startDate.toZonedDateTime({
				timeZone: host.displayZone,
				plainTime: '09:00'
			});
			editorStart = start.toPlainDateTime().toString().slice(0, 16);
			editorEnd = start
				.add({ minutes: Math.max(30, host.snapMinutes) })
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
		}
		editorAllDay = allDay;
		updateEditorPreview();
	}

	function changeEditorTimeZone(timeZone: string): void {
		if (editorAllDay) {
			editorTimeZone = timeZone;
			updateEditorPreview();
			return;
		}
		try {
			Temporal.Now.zonedDateTimeISO(timeZone);
			const start = Temporal.ZonedDateTime.from(
				`${editorStart}[${editorTimeZone}]`
			);
			const end = Temporal.ZonedDateTime.from(
				`${editorEnd}[${editorTimeZone}]`
			);
			editorStart = start
				.withTimeZone(timeZone)
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
			editorEnd = end
				.withTimeZone(timeZone)
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
			editorTimeZone = timeZone;
			updateEditorPreview();
		} catch {
			editorError = 'Choose a valid time zone.';
		}
	}

	function sameEditorTime(a: string | null, b: string | null): boolean {
		if (!a || !b) return a === b;
		const date = /^\d{4}-\d{2}-\d{2}$/.test(a);
		if (date !== /^\d{4}-\d{2}-\d{2}$/.test(b)) return false;
		return date
			? a === b
			: Temporal.ZonedDateTime.compare(
					Temporal.ZonedDateTime.from(a),
					Temporal.ZonedDateTime.from(b)
				) === 0;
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
				editorParticipants = saved.participants ?? [];
			}
		} catch (error) {
			editorError =
				error instanceof Error ? error.message : 'Could not send the response';
		}
	}

	async function saveEntry(): Promise<void> {
		if (scopeDialog) return;
		editorError = null;
		try {
			updateEditorPreview();
			if (editorDateError) throw new Error(editorDateError);
			const destination = host.calendars.find(
				(calendar) => calendar.id === editorCalendarId
			);
			if (
				!destination ||
				destination.readOnly ||
				(editorKind === 'event'
					? !destination.supports.events
					: !destination.supports.tasks)
			) {
				throw new Error(
					`Choose a writable calendar that supports ${editorKind}s.`
				);
			}
			const undated = editorUndated;
			const start = undated
				? null
				: editorAllDay
					? Temporal.PlainDate.from(editorStart).toString()
					: Temporal.PlainDateTime.from(editorStart)
							.toZonedDateTime(editorTimeZone)
							.toString();
			const end = undated
				? null
				: editorAllDay
					? Temporal.PlainDate.from(editorEnd).toString()
					: Temporal.PlainDateTime.from(editorEnd)
							.toZonedDateTime(editorTimeZone)
							.toString();
			const eventDetails =
				editorKind === 'event'
					? {
							...(destination.capabilities?.availability === 'read-write'
								? { availability: editorAvailability }
								: {}),
							...(destination.capabilities?.visibility === 'read-write'
								? { visibility: editorVisibility }
								: {})
						}
					: {};
			const participantsChanged =
				JSON.stringify(editorParticipants) !==
				JSON.stringify(selectedItem?.participants ?? []);
			if (
				editorKind === 'event' &&
				participantsChanged &&
				destination.capabilities?.participantNotifications === 'controllable'
			) {
				const confirmed = window.confirm(
					'Participant changes may send invitations or updates through this provider. Continue and notify participants?'
				);
				if (!confirmed) return;
			}
			if (selectedItem) {
				let original = selectedItem;
				const completionChanged = Boolean(
					original.task &&
					editorCompleted !== (original.task.status === 'COMPLETED')
				);
				const completingOccurrence =
					completionChanged && editorCompleted && isRecurring(original);
				const patch: ItemPatch = {
					scope: 'series',
					etag: original.etag,
					seriesEtag: original.seriesEtag
				};
				if (editorTitle !== original.title) patch.title = editorTitle;
				if (editorLocation !== (original.location ?? ''))
					patch.location = editorLocation || null;
				if (editorDescription !== (original.description ?? ''))
					patch.description = editorDescription || null;
				if (editorCalendarId !== original.calendarId)
					patch.calendarId = editorCalendarId;
				const scheduleChanged =
					editorAllDay !== original.allDay ||
					undated !== (original.start === null) ||
					(!undated &&
						(!sameEditorTime(start, editorOriginalTimes?.start ?? null) ||
							!sameEditorTime(end, editorOriginalTimes?.end ?? null)));
				if (scheduleChanged) {
					patch.start = start;
					patch.end = end;
					if (!undated) patch.allDay = editorAllDay;
				}
				if (
					destination.capabilities?.timeZone === 'read-write' &&
					editorTimeZone !==
						(original.timeZone ??
							(original.start instanceof Temporal.ZonedDateTime
								? original.start.timeZoneId
								: host.displayZone))
				)
					patch.timeZone = editorTimeZone;
				const repeatChanged = !sameRecurrenceRule(
					editorRecurrence,
					original.recurrenceRule
				);
				if (
					destination.capabilities?.recurrence === 'read-write' &&
					repeatChanged &&
					!completingOccurrence
				) {
					if (
						editorKind === 'task' &&
						(undated || (!original.task?.start && !scheduleChanged))
					)
						throw new Error(
							'Set an explicit start schedule before repeating this task.'
						);
					patch.recurrenceRule = editorRecurrence;
				}
				if (
					destination.capabilities?.reminders === 'read-write' &&
					JSON.stringify(editorReminders) !==
						JSON.stringify(original.reminders ?? [])
				)
					patch.reminders = editorReminders;
				if (editorKind === 'event') {
					if (
						eventDetails.availability &&
						eventDetails.availability !== original.availability
					)
						patch.availability = eventDetails.availability;
					if (
						eventDetails.visibility &&
						eventDetails.visibility !== original.visibility
					)
						patch.visibility = eventDetails.visibility;
					if (
						destination.capabilities?.participants === 'read-write' &&
						participantsChanged
					) {
						patch.participants = editorParticipants;
						patch.notifyParticipants = true;
					}
				}
				const fieldsChanged = Object.keys(patch).some(
					(key) => !['scope', 'etag', 'seriesEtag'].includes(key)
				);
				if (completingOccurrence) {
					patch.scope = 'occurrence';
					patch.status = 'COMPLETED';
				} else if (isRecurring(original) && fieldsChanged) {
					const scope = await chooseRecurrenceScope(
						false,
						repeatChanged || Boolean(patch.calendarId)
					);
					if (!scope || scope === 'future') return;
					patch.scope = scope;
				}
				if (completionChanged && !completingOccurrence) {
					original = await host.updateItem(original, {
						scope: isRecurring(original) ? 'occurrence' : 'series',
						etag: original.etag,
						status: editorCompleted ? 'COMPLETED' : 'NEEDS-ACTION'
					});
					selectedItem = original;
					patch.etag = original.etag;
				}
				if (fieldsChanged || completingOccurrence) {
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
				const created = await host.createItem({
					calendarId: editorCalendarId,
					title: editorTitle,
					location: editorLocation || null,
					description: editorDescription || null,
					...eventDetails,
					allDay: undated ? false : editorAllDay,
					start,
					end,
					kind: editorKind,
					...(destination.capabilities?.recurrence === 'read-write'
						? { recurrenceRule: editorRecurrence }
						: {}),
					...(destination.capabilities?.timeZone === 'read-write'
						? { timeZone: editorTimeZone }
						: {}),
					...(destination.capabilities?.reminders === 'read-write'
						? { reminders: editorReminders }
						: {}),
					...(editorKind === 'event' &&
					destination.capabilities?.participants === 'read-write' &&
					participantsChanged
						? { participants: editorParticipants, notifyParticipants: true }
						: {})
				});
				host.upsertTask(created);
				rememberDraftKind(editorKind);
				if (isRecurring(created)) await host.refreshRecurringViews();
				if (created.task && editorCompleted)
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
		selectedItem = null;
		editorAnchor = null;
		editorTitle = values.title;
		editorLocation = '';
		editorDescription = '';
		editorAvailability = 'busy';
		editorVisibility = 'default';
		editorTimeZone = host.displayZone;
		editorRecurrence = null;
		editorReminders = [];
		editorParticipants = [];
		editorCalendarId = values.calendarId;
		editorKind = 'event';
		editorCompleted = false;
		editorAllDay = values.allDay;
		editorPendingDuration = null;
		applyRememberedDraftKind();
		applyDraftReminderDefault();
		editorStart = values.allDay
			? values.start
			: Temporal.ZonedDateTime.from(values.start)
					.withTimeZone(host.displayZone)
					.toPlainDateTime()
					.toString()
					.slice(0, 16);
		editorEnd = values.allDay
			? values.end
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
		get editorTitle() {
			return editorTitle;
		},
		get editorLocation() {
			return editorLocation;
		},
		set editorLocation(value) {
			editorLocation = value;
		},
		get editorDescription() {
			return editorDescription;
		},
		set editorDescription(value) {
			editorDescription = value;
		},
		get editorAvailability() {
			return editorAvailability;
		},
		set editorAvailability(value) {
			editorAvailability = value;
		},
		get editorVisibility() {
			return editorVisibility;
		},
		set editorVisibility(value) {
			editorVisibility = value;
		},
		get editorTimeZone() {
			return editorTimeZone;
		},
		get editorRecurrence() {
			return editorRecurrence;
		},
		set editorRecurrence(value) {
			editorRecurrence = value;
		},
		get editorReminders() {
			return editorReminders;
		},
		set editorReminders(value) {
			editorReminders = value;
		},
		get editorParticipants() {
			return editorParticipants;
		},
		set editorParticipants(value) {
			editorParticipants = value;
		},
		get editorStart() {
			return editorStart;
		},
		get editorEnd() {
			return editorEnd;
		},
		get editorPreview() {
			return editorPreview;
		},
		get editorAllDay() {
			return editorAllDay;
		},
		get editorCalendarId() {
			return editorCalendarId;
		},
		get editorKind() {
			return editorKind;
		},
		get editorUndated() {
			return editorUndated;
		},
		get editorCompleted() {
			return editorCompleted;
		},
		set editorCompleted(value) {
			editorCompleted = value;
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
