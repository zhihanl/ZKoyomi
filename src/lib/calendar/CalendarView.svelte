<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount, untrack } from 'svelte';
	import { Temporal } from 'temporal-polyfill';
	import { createItemStore, getPrefetchRange } from './client-store.js';
	import { layoutAllDayItems, layoutTimedItems } from './grid/index.js';
	import {
		initialPointerState,
		transitionPointer,
		type PointerEffect,
		type PointerInput,
		type PointerState,
		type PointerTarget
	} from './interaction/pointer.js';
	import { applyZoomBatch, type ZoomInput } from './interaction/zoom.js';
	import { parseCalendarItem } from './item.js';
	import {
		minutesFromLocalMidnight,
		snapToStep,
		toDisplayZone,
		weekRange
	} from './time.js';
	import type {
		Calendar,
		CalendarItem,
		PlainDate,
		Source,
		ZonedDateTime
	} from './types.js';

	const itemStore = createItemStore();
	const displayZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	const itemState = $state({
		items: [] as CalendarItem[],
		loading: false,
		error: null as string | null,
		notice: null as string | null
	});

	let sources = $state<Source[]>([]);
	let calendars = $state<Calendar[]>([]);
	let visibilityError = $state<string | null>(null);
	let viewMode = $state<'week' | 'day'>('week');
	let firstDayOfWeek = $state(1);
	let focusDate = $state(
		Temporal.Now.zonedDateTimeISO(displayZone).toPlainDate()
	);
	let now = $state(Temporal.Now.zonedDateTimeISO(displayZone));
	let pxPerMin = $state(1);
	let selectedItem = $state<CalendarItem | null>(null);
	let editorOpen = $state(false);
	let editorTitle = $state('');
	let editorStart = $state('');
	let editorEnd = $state('');
	let editorAllDay = $state(false);
	let editorCalendarId = $state('');
	let editorKind = $state<'event' | 'task'>('event');
	let editorCompleted = $state(false);
	let editorError = $state<string | null>(null);
	let overflowDay = $state<number | null>(null);
	let mounted = $state(false);
	let scrollElement: HTMLDivElement;
	let gridRoot: HTMLDivElement;
	let calendarPanel: HTMLElement;
	let initialScrollApplied = false;
	let zoomQueue: ZoomInput[] = [];
	let zoomFrame: number | null = null;
	let pointerState: PointerState = initialPointerState;
	let pointerPreview = $state<{
		itemId: string | null;
		allDay: boolean;
		start: string;
		end: string;
		dayIndex: number;
		title: string;
		calendarId: string;
	} | null>(null);
	let touchLongPress: number | null = null;
	let autoScrollFrame: number | null = null;
	let pointerClientY: number | null = null;
	let touchOrigin: {
		pointerId: number;
		x: number;
		y: number;
		target: PointerTarget;
	} | null = null;
	let suppressClick = false;

	const unsubscribe = itemStore.state.subscribe((state) => {
		itemState.items = state.items;
		itemState.loading = state.loading;
		itemState.error = state.error;
		itemState.notice = state.notice;
		if (selectedItem) {
			selectedItem =
				state.items.find((item) => item.id === selectedItem?.id) ??
				selectedItem;
		}
	});

	const visibleRange = $derived.by(() => {
		const focus = zonedStartOfDay(focusDate);
		if (viewMode === 'day') {
			return { start: focus, end: focus.add({ days: 1 }) };
		}
		return weekRange(focus, firstDayOfWeek);
	});

	const dayDates = $derived.by(() => {
		const dayCount = viewMode === 'week' ? 7 : 1;
		return Array.from({ length: dayCount }, (_, index) =>
			visibleRange.start.toPlainDate().add({ days: index })
		);
	});

	const rangeTitle = $derived(
		formatRangeTitle(visibleRange.start, visibleRange.end, viewMode)
	);
	const today = $derived(now.toPlainDate().toString());
	const currentMinute = $derived(minutesFromLocalMidnight(now));
	const visibleCalendars = $derived(
		new Set(
			calendars
				.filter((calendar) => calendar.visible)
				.map((calendar) => calendar.id)
		)
	);
	const visibleItems = $derived(
		itemState.items.filter((item) => visibleCalendars.has(item.calendarId))
	);
	const editorCalendars = $derived.by(() => {
		const selectedCalendarId = selectedItem?.calendarId;
		const itemCalendar = selectedCalendarId
			? calendars.find((calendar) => calendar.id === selectedCalendarId)
			: null;
		return calendars.filter((calendar) =>
			itemCalendar ? calendar.sourceId === itemCalendar.sourceId : true
		);
	});
	const timedLayout = $derived(
		layoutTimedItems(
			visibleItems.filter((item) => !item.allDay),
			dayDates,
			displayZone,
			1
		)
	);
	const allDayLayout = $derived(
		layoutAllDayItems(
			visibleItems.filter((item) => item.allDay),
			visibleRange.start.toPlainDate(),
			visibleRange.end.toPlainDate(),
			3
		)
	);
	const visibleAllDayBars = $derived(
		allDayLayout.items.filter((item) => !item.hidden)
	);
	const previewBar = $derived(allDayPreviewGeometry());

	function zonedStartOfDay(date: PlainDate): ZonedDateTime {
		return Temporal.ZonedDateTime.from({
			timeZone: displayZone,
			year: date.year,
			month: date.month,
			day: date.day,
			hour: 0
		});
	}

	function formatRangeTitle(
		start: ZonedDateTime,
		end: ZonedDateTime,
		mode: 'week' | 'day'
	): string {
		const lastDate = end.subtract({ days: 1 }).toPlainDate();
		if (mode === 'day') {
			return new Intl.DateTimeFormat(undefined, {
				weekday: 'long',
				month: 'long',
				day: 'numeric',
				year: 'numeric'
			}).format(start.epochMilliseconds);
		}
		const formatter = new Intl.DateTimeFormat(undefined, {
			month: 'long',
			day: 'numeric',
			year: 'numeric'
		});
		return `${formatter.format(start.epochMilliseconds)} – ${formatter.format(zonedStartOfDay(lastDate).epochMilliseconds)}`;
	}

	function formatDayLabel(date: PlainDate): string {
		const value = date.toZonedDateTime({
			timeZone: displayZone,
			plainTime: '12:00'
		});
		return new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(
			value.epochMilliseconds
		);
	}

	function formatDayNumber(date: PlainDate): string {
		const value = date.toZonedDateTime({
			timeZone: displayZone,
			plainTime: '12:00'
		});
		return new Intl.DateTimeFormat(undefined, { day: 'numeric' }).format(
			value.epochMilliseconds
		);
	}

	function loadVisibleItems(): Promise<void> {
		return itemStore.load(
			getPrefetchRange(
				visibleRange.start,
				visibleRange.end,
				viewMode === 'week' ? 7 : 1
			)
		);
	}

	async function loadCalendars(): Promise<void> {
		try {
			const response = await fetch('/api/calendars');
			const payload: unknown = await response.json();
			if (!response.ok) {
				const message =
					typeof payload === 'object' &&
					payload !== null &&
					'error' in payload &&
					typeof payload.error === 'string'
						? payload.error
						: `Could not load calendars (HTTP ${response.status})`;
				throw new Error(message);
			}
			if (
				typeof payload !== 'object' ||
				payload === null ||
				!('sources' in payload) ||
				!('calendars' in payload) ||
				!Array.isArray(payload.sources) ||
				!Array.isArray(payload.calendars)
			) {
				throw new TypeError('Calendars API returned an invalid response');
			}
			sources = payload.sources as Source[];
			const savedVisibility = readVisibilityPreferences();
			calendars = (payload.calendars as Calendar[]).map((calendar) => ({
				...calendar,
				visible: savedVisibility[calendar.id] ?? calendar.visible
			}));
		} catch (error) {
			visibilityError =
				error instanceof Error
					? error.message
					: 'Could not load calendar sources';
		}
	}

	function readVisibilityPreferences(): Record<string, boolean> {
		try {
			const raw = localStorage.getItem('zkoyomi.calendarVisibility');
			if (!raw) return {};
			const parsed: unknown = JSON.parse(raw);
			if (
				typeof parsed !== 'object' ||
				parsed === null ||
				Array.isArray(parsed)
			) {
				throw new TypeError(
					'Saved calendar visibility preferences are invalid'
				);
			}
			const result: Record<string, boolean> = {};
			for (const [id, value] of Object.entries(parsed)) {
				if (typeof value !== 'boolean') {
					throw new TypeError(
						'Saved calendar visibility preferences are invalid'
					);
				}
				result[id] = value;
			}
			return result;
		} catch (error) {
			visibilityError =
				error instanceof Error
					? error.message
					: 'Could not load saved calendar visibility';
			return {};
		}
	}

	function toggleCalendar(calendarId: string): void {
		calendars = calendars.map((calendar) =>
			calendar.id === calendarId
				? { ...calendar, visible: !calendar.visible }
				: calendar
		);
		try {
			localStorage.setItem(
				'zkoyomi.calendarVisibility',
				JSON.stringify(
					Object.fromEntries(
						calendars.map((calendar) => [calendar.id, calendar.visible])
					)
				)
			);
			visibilityError = null;
		} catch (error) {
			visibilityError =
				error instanceof Error
					? error.message
					: 'Could not save calendar visibility';
		}
	}

	function navigate(direction: -1 | 1): void {
		focusDate = focusDate.add({
			days: (viewMode === 'week' ? 7 : 1) * direction
		});
		initialScrollApplied = false;
	}

	function goToday(): void {
		focusDate = Temporal.Now.zonedDateTimeISO(displayZone).toPlainDate();
		initialScrollApplied = false;
	}

	function openItem(item: CalendarItem, event?: Event): void {
		if (suppressClick) {
			suppressClick = false;
			event?.preventDefault();
			event?.stopPropagation();
			return;
		}
		event?.stopPropagation();
		selectedItem = item;
		editorTitle = item.title;
		editorAllDay = item.allDay;
		editorStart = item.allDay
			? (item.start as PlainDate).toString()
			: (item.start as ZonedDateTime).toPlainDateTime().toString().slice(0, 16);
		editorEnd = item.allDay
			? (item.end as PlainDate).toString()
			: (item.end as ZonedDateTime).toPlainDateTime().toString().slice(0, 16);
		editorCalendarId = item.calendarId;
		editorKind = item.kind;
		editorCompleted = item.task?.status === 'COMPLETED';
		editorError = null;
		editorOpen = true;
	}

	function openDraft(
		date = now.toPlainDate(),
		minute?: number,
		allDay = false
	): void {
		selectedItem = null;
		editorAllDay = allDay;
		editorKind = 'event';
		editorCompleted = false;
		editorTitle = '';
		editorCalendarId = writableCalendarId();
		if (allDay) {
			editorStart = date.toString();
			editorEnd = date.add({ days: 1 }).toString();
		} else {
			const startMinute =
				minute ?? snapToStep(minutesFromLocalMidnight(now), 15);
			const start = zonedStartOfDay(date).add({ minutes: startMinute });
			editorStart = start.toPlainDateTime().toString().slice(0, 16);
			editorEnd = start
				.add({ minutes: 30 })
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
		}
		editorError = null;
		editorOpen = true;
	}

	function writableCalendarId(): string {
		return (
			calendars.find(
				(calendar) =>
					calendar.visible && !calendar.readOnly && calendar.supports.events
			)?.id ?? ''
		);
	}

	function changeEditorAllDay(allDay: boolean): void {
		if (editorAllDay === allDay) return;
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
				timeZone: displayZone,
				plainTime: '09:00'
			});
			editorStart = start.toPlainDateTime().toString().slice(0, 16);
			editorEnd = start
				.add({ minutes: 30 })
				.toPlainDateTime()
				.toString()
				.slice(0, 16);
		}
		editorAllDay = allDay;
	}

	async function saveEntry(): Promise<void> {
		editorError = null;
		try {
			const start = editorAllDay
				? Temporal.PlainDate.from(editorStart).toString()
				: Temporal.PlainDateTime.from(editorStart)
						.toZonedDateTime(displayZone)
						.toString();
			const end = editorAllDay
				? Temporal.PlainDate.from(editorEnd).toString()
				: Temporal.PlainDateTime.from(editorEnd)
						.toZonedDateTime(displayZone)
						.toString();
			if (selectedItem) {
				await itemStore.update(selectedItem.id, {
					scope: 'series',
					etag: selectedItem.etag,
					title: editorTitle,
					calendarId: editorCalendarId,
					allDay: editorAllDay,
					start,
					end,
					...(selectedItem.task
						? { status: editorCompleted ? 'COMPLETED' : 'NEEDS-ACTION' }
						: {})
				});
			} else {
				const response = await fetch('/api/items', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						calendarId: editorCalendarId,
						title: editorTitle,
						allDay: editorAllDay,
						start,
						end,
						kind: editorKind,
						...(editorKind === 'task' && editorCompleted
							? { status: 'COMPLETED' }
							: {})
					})
				});
				const payload: unknown = await response.json();
				if (!response.ok) {
					const message =
						typeof payload === 'object' &&
						payload !== null &&
						'error' in payload &&
						typeof payload.error === 'string'
							? payload.error
							: `Could not create entry (HTTP ${response.status})`;
					throw new Error(message);
				}
				itemStore.insert(parseCalendarItem(JSON.stringify(payload)));
			}
			editorOpen = false;
			selectedItem = null;
		} catch (error) {
			editorError =
				error instanceof Error ? error.message : 'Could not save entry';
		}
	}

	function timedBlocksForDay(dayIndex: number) {
		return timedLayout
			.filter((item) => item.dayIndex === dayIndex)
			.map((layout) => ({ ...layout, item: itemById(layout.itemId) }));
	}

	function itemById(itemId: string): CalendarItem {
		const item = itemState.items.find((candidate) => candidate.id === itemId);
		if (!item)
			throw new Error(`Calendar item "${itemId}" disappeared during layout`);
		return item;
	}

	function hiddenAllDayItemsForDay(dayIndex: number): CalendarItem[] {
		return allDayLayout.items
			.filter(
				(item) =>
					item.hidden &&
					item.startDayIndex <= dayIndex &&
					dayIndex < item.endDayIndex
			)
			.map((item) => itemById(item.itemId));
	}

	function timedPreviewForDay(date: PlainDate) {
		if (!pointerPreview || pointerPreview.allDay) return null;
		const start = Temporal.ZonedDateTime.from(
			pointerPreview.start
		).withTimeZone(displayZone);
		if (start.toPlainDate().toString() !== date.toString()) return null;
		const end = Temporal.ZonedDateTime.from(pointerPreview.end).withTimeZone(
			displayZone
		);
		const top = minutesFromLocalMidnight(start);
		const endMinute =
			Temporal.PlainDate.compare(end.toPlainDate(), date) > 0
				? 1440
				: minutesFromLocalMidnight(end);
		return { top, height: Math.max(15, endMinute - top) };
	}

	function allDayPreviewGeometry() {
		if (!pointerPreview?.allDay) return null;
		const visibleStart = visibleRange.start.toPlainDate();
		const start = Temporal.PlainDate.from(pointerPreview.start);
		const end = Temporal.PlainDate.from(pointerPreview.end);
		const startDayIndex = Math.max(0, start.since(visibleStart).days);
		const endDayIndex = Math.min(dayDates.length, end.since(visibleStart).days);
		if (startDayIndex >= endDayIndex) return null;
		return { startDayIndex, endDayIndex };
	}

	function calendarColor(calendarId: string): string {
		return (
			calendars.find((calendar) => calendar.id === calendarId)?.color ??
			'#5366a4'
		);
	}

	function scrollToInitialPosition(): void {
		if (!scrollElement || initialScrollApplied) return;
		const nowIsVisible =
			Temporal.PlainDate.compare(
				visibleRange.start.toPlainDate(),
				now.toPlainDate()
			) <= 0 &&
			Temporal.PlainDate.compare(
				now.toPlainDate(),
				visibleRange.end.toPlainDate()
			) < 0;
		const minute = nowIsVisible ? currentMinute : 8 * 60;
		scrollElement.scrollTop = Math.max(
			0,
			minute * pxPerMin - scrollElement.clientHeight / 3
		);
		initialScrollApplied = true;
	}

	function handleKeydown(event: KeyboardEvent): void {
		if (event.key === 'Escape' && pointerState.phase !== 'idle') {
			event.preventDefault();
			dispatchPointer({ type: 'escape' });
			return;
		}
		if (event.key === 'Escape' && editorOpen) {
			editorOpen = false;
			return;
		}
		const target = event.target;
		if (
			target instanceof HTMLElement &&
			(target.isContentEditable ||
				target.closest('input, textarea, select, [contenteditable="true"]'))
		) {
			return;
		}
		if (
			event.key === 'Delete' &&
			editorOpen &&
			selectedItem &&
			!selectedItem.readOnly
		) {
			event.preventDefault();
			void deleteSelectedItem();
			return;
		}
		if (event.key.toLowerCase() === 't') goToday();
		else if (event.key === 'ArrowLeft') navigate(-1);
		else if (event.key === 'ArrowRight') navigate(1);
		else if (event.key.toLowerCase() === 'w') viewMode = 'week';
		else if (event.key.toLowerCase() === 'c') {
			const date =
				dayDates.find((candidate) => candidate.toString() === today) ??
				dayDates[0];
			openDraft(date, nextFreeSlot(date));
		}
	}

	function nextFreeSlot(date: PlainDate): number {
		const candidates = visibleItems
			.filter((item) => !item.allDay && isTimedItemOnDate(item, date))
			.map((item) => {
				const start = toDisplayZone(item.start as ZonedDateTime, displayZone);
				const end = toDisplayZone(item.end as ZonedDateTime, displayZone);
				return {
					start:
						Temporal.PlainDate.compare(start.toPlainDate(), date) < 0
							? 0
							: minutesFromLocalMidnight(start),
					end:
						Temporal.PlainDate.compare(end.toPlainDate(), date) > 0
							? 1440
							: minutesFromLocalMidnight(end)
				};
			})
			.sort((left, right) => left.start - right.start);
		let minute = snapToStep(
			date.toString() === today ? Math.max(currentMinute, 8 * 60) : 8 * 60,
			15
		);
		for (const item of candidates) {
			if (minute + 30 <= item.start) break;
			if (minute < item.end && minute + 30 > item.start) {
				minute = snapToStep(item.end, 15);
			}
		}
		return Math.min(1410, minute);
	}

	function isTimedItemOnDate(item: CalendarItem, date: PlainDate): boolean {
		const start = toDisplayZone(item.start as ZonedDateTime, displayZone);
		const end = toDisplayZone(item.end as ZonedDateTime, displayZone);
		const dateStart = zonedStartOfDay(date).toInstant().epochNanoseconds;
		const dateEnd = zonedStartOfDay(date.add({ days: 1 })).toInstant()
			.epochNanoseconds;
		return (
			start.toInstant().epochNanoseconds < dateEnd &&
			end.toInstant().epochNanoseconds > dateStart
		);
	}

	async function deleteSelectedItem(): Promise<void> {
		if (!selectedItem) return;
		try {
			await itemStore.remove(selectedItem.id);
			editorOpen = false;
			selectedItem = null;
		} catch (error) {
			itemState.notice =
				error instanceof Error ? error.message : 'Could not delete item';
		}
	}

	async function toggleTaskCompletion(
		item: CalendarItem,
		event: Event
	): Promise<void> {
		event.stopPropagation();
		if (!item.task || item.readOnly) return;
		try {
			await itemStore.update(item.id, {
				scope: 'series',
				etag: item.etag,
				status: item.task.status === 'COMPLETED' ? 'NEEDS-ACTION' : 'COMPLETED'
			});
		} catch (error) {
			itemState.notice =
				error instanceof Error ? error.message : 'Could not update task';
		}
	}

	function setPxPerMin(value: number): void {
		pxPerMin = Math.min(4, Math.max(0.5, value));
		gridRoot?.style.setProperty('--px-per-min', String(pxPerMin));
		try {
			localStorage.setItem('zkoyomi.pxPerMin', String(pxPerMin));
		} catch (error) {
			itemState.notice =
				error instanceof Error ? error.message : 'Could not save calendar zoom';
		}
	}

	function handleZoomWheel(event: WheelEvent): void {
		if (
			(!event.ctrlKey && !event.metaKey) ||
			!event.cancelable ||
			!scrollElement
		)
			return;
		event.preventDefault();
		const unit =
			event.deltaMode === WheelEvent.DOM_DELTA_LINE
				? 16
				: event.deltaMode === WheelEvent.DOM_DELTA_PAGE
					? scrollElement.clientHeight
					: 1;
		zoomQueue.push({
			deltaY: event.deltaY * unit,
			pointerY:
				event.clientY -
				scrollElement.getBoundingClientRect().top -
				scrollElement.clientTop,
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey
		});
		if (zoomFrame !== null) return;
		zoomFrame = requestAnimationFrame(() => {
			zoomFrame = null;
			const inputs = zoomQueue;
			zoomQueue = [];
			const next = applyZoomBatch(
				{ pxPerMin, scrollTop: scrollElement.scrollTop },
				inputs,
				{ min: 0.5, max: 4 }
			);
			pxPerMin = next.pxPerMin;
			gridRoot.style.setProperty('--px-per-min', String(next.pxPerMin));
			scrollElement.scrollTop = next.scrollTop;
			try {
				localStorage.setItem('zkoyomi.pxPerMin', String(next.pxPerMin));
			} catch (error) {
				itemState.notice =
					error instanceof Error
						? error.message
						: 'Could not save calendar zoom';
			}
		});
	}

	function createAtPointer(date: PlainDate, event: MouseEvent): void {
		if (suppressClick) {
			suppressClick = false;
			event.preventDefault();
			return;
		}
		const target = event.currentTarget;
		if (!(target instanceof HTMLElement)) return;
		const bounds = target.getBoundingClientRect();
		const minute = snapToStep(
			(event.clientY - bounds.top + (scrollElement?.scrollTop ?? 0)) / pxPerMin,
			15
		);
		openDraft(date, Math.max(0, Math.min(1439, minute)));
	}

	function pointerPositionAt(point: { x: number; y: number }) {
		if (!calendarPanel || !scrollElement) return null;
		const dayCells = Array.from(
			calendarPanel.querySelectorAll<HTMLElement>('.all-day-cell')
		);
		for (const cell of dayCells) {
			const bounds = cell.getBoundingClientRect();
			if (
				point.x >= bounds.left &&
				point.x < bounds.right &&
				point.y >= bounds.top &&
				point.y < bounds.bottom
			) {
				return {
					dayIndex: Number(cell.dataset.dayIndex),
					minute: 0,
					allDay: true
				};
			}
		}
		const scrollBounds = scrollElement.getBoundingClientRect();
		if (point.y < scrollBounds.top || point.y >= scrollBounds.bottom)
			return null;
		const columns = Array.from(
			calendarPanel.querySelectorAll<HTMLElement>('.day-column')
		);
		for (const column of columns) {
			const bounds = column.getBoundingClientRect();
			if (
				point.x >= bounds.left &&
				point.x < bounds.right &&
				point.y >= bounds.top &&
				point.y < bounds.bottom
			) {
				const minute = snapToStep((point.y - bounds.top) / pxPerMin, 15);
				return {
					dayIndex: Number(column.dataset.dayIndex),
					minute: Math.max(0, Math.min(1439, minute)),
					allDay: false
				};
			}
		}
		return null;
	}

	function pointerTargetAt(event: PointerEvent): PointerTarget | null {
		const element = document.elementFromPoint(event.clientX, event.clientY);
		if (element instanceof HTMLInputElement && element.type === 'checkbox')
			return null;
		const button = element?.closest('button');
		if (
			button &&
			!button.matches('[data-item-id], .all-day-cell, .create-space')
		) {
			return null;
		}
		const itemElement = element?.closest<HTMLElement>('[data-item-id]');
		if (!itemElement) return { kind: 'empty' };
		const itemId = itemElement.dataset.itemId;
		if (!itemId) return { kind: 'empty' };
		const item = itemState.items.find((candidate) => candidate.id === itemId);
		if (!item) return { kind: 'empty' };
		const bounds = itemElement.getBoundingClientRect();
		const edgeDistance = 7;
		if (item.allDay) {
			if (bounds.right - event.clientX <= edgeDistance) {
				return { kind: 'edge', itemId, editable: !item.readOnly, edge: 'end' };
			}
		} else {
			if (event.clientY - bounds.top <= edgeDistance) {
				return {
					kind: 'edge',
					itemId,
					editable: !item.readOnly,
					edge: 'start'
				};
			}
			if (bounds.bottom - event.clientY <= edgeDistance) {
				return { kind: 'edge', itemId, editable: !item.readOnly, edge: 'end' };
			}
		}
		return { kind: 'item', itemId, editable: !item.readOnly };
	}

	function instantOnGrid(dayIndex: number, minute: number): ZonedDateTime {
		const date = visibleRange.start.toPlainDate().add({ days: dayIndex });
		return zonedStartOfDay(date).add({ minutes: minute });
	}

	function gestureValues(gesture: Extract<PointerState, { phase: 'active' }>) {
		const from = pointerPositionAt(gesture.start);
		const to = pointerPositionAt(gesture.current);
		if (!from || !to) return null;

		if (gesture.operation === 'create') {
			if (to.allDay) {
				const firstDay = from.allDay
					? Math.min(from.dayIndex, to.dayIndex)
					: to.dayIndex;
				const lastDayExclusive = from.allDay
					? Math.max(from.dayIndex, to.dayIndex) + 1
					: to.dayIndex + 1;
				const startDate = visibleRange.start
					.toPlainDate()
					.add({ days: firstDay });
				return {
					itemId: null,
					allDay: true,
					start: startDate.toString(),
					end: startDate.add({ days: lastDayExclusive - firstDay }).toString(),
					dayIndex: firstDay,
					title: '',
					calendarId: writableCalendarId()
				};
			}
			if (from.allDay) {
				const start = instantOnGrid(to.dayIndex, to.minute);
				return {
					itemId: null,
					allDay: false,
					start: start.toString(),
					end: start.add({ minutes: 30 }).toString(),
					dayIndex: to.dayIndex,
					title: '',
					calendarId: writableCalendarId()
				};
			}
			const startMinute = Math.min(from.minute, to.minute);
			const endMinute = Math.max(from.minute, to.minute);
			const start = instantOnGrid(to.dayIndex, startMinute);
			const end = instantOnGrid(
				to.dayIndex,
				endMinute <= startMinute ? startMinute + 15 : endMinute
			);
			return {
				itemId: null,
				allDay: false,
				start: start.toString(),
				end: end.toString(),
				dayIndex: to.dayIndex,
				title: '',
				calendarId: writableCalendarId()
			};
		}

		if (gesture.target.kind === 'empty') return null;
		const original = itemById(gesture.target.itemId);
		if (gesture.operation === 'resize') {
			if (original.allDay) {
				const originalStart = original.start as PlainDate;
				const end = visibleRange.start
					.toPlainDate()
					.add({ days: to.dayIndex + 1 });
				return {
					itemId: original.id,
					allDay: true,
					start: originalStart.toString(),
					end:
						Temporal.PlainDate.compare(end, originalStart) <= 0
							? originalStart.add({ days: 1 }).toString()
							: end.toString(),
					dayIndex: to.dayIndex,
					title: original.title,
					calendarId: original.calendarId
				};
			}
			const start = toDisplayZone(original.start as ZonedDateTime, displayZone);
			const end = toDisplayZone(original.end as ZonedDateTime, displayZone);
			const target = instantOnGrid(to.dayIndex, to.minute);
			const minimumEnd = start.add({ minutes: 15 });
			const nextStart =
				gesture.target.kind === 'edge' && gesture.target.edge === 'start'
					? target.toInstant().epochNanoseconds <
						end.toInstant().epochNanoseconds - 900_000_000_000n
						? target
						: end.subtract({ minutes: 15 })
					: start;
			const nextEnd =
				gesture.target.kind === 'edge' && gesture.target.edge === 'end'
					? target.toInstant().epochNanoseconds >
						start.toInstant().epochNanoseconds + 900_000_000_000n
						? target
						: minimumEnd
					: end;
			return {
				itemId: original.id,
				allDay: false,
				start: nextStart.toString(),
				end: nextEnd.toString(),
				dayIndex: to.dayIndex,
				title: original.title,
				calendarId: original.calendarId
			};
		}

		if (to.allDay) {
			const start = visibleRange.start.toPlainDate().add({ days: to.dayIndex });
			const daySpan = original.allDay
				? (original.end as PlainDate).since(original.start as PlainDate).days
				: 1;
			return {
				itemId: original.id,
				allDay: true,
				start: start.toString(),
				end: start.add({ days: Math.max(1, daySpan) }).toString(),
				dayIndex: to.dayIndex,
				title: original.title,
				calendarId: original.calendarId
			};
		}
		if (original.allDay) {
			const start = instantOnGrid(to.dayIndex, to.minute);
			return {
				itemId: original.id,
				allDay: false,
				start: start.toString(),
				end: start.add({ minutes: 30 }).toString(),
				dayIndex: to.dayIndex,
				title: original.title,
				calendarId: original.calendarId
			};
		}
		const originalStart = toDisplayZone(
			original.start as ZonedDateTime,
			displayZone
		);
		const originalEnd = toDisplayZone(
			original.end as ZonedDateTime,
			displayZone
		);
		const deltaMinutes =
			(to.dayIndex - from.dayIndex) * 1440 + to.minute - from.minute;
		const nextStart = originalStart
			.toPlainDateTime()
			.add({ minutes: deltaMinutes })
			.toZonedDateTime(displayZone);
		const durationMinutes =
			Number(
				originalEnd.toInstant().epochNanoseconds -
					originalStart.toInstant().epochNanoseconds
			) / 60_000_000_000;
		return {
			itemId: original.id,
			allDay: false,
			start: nextStart.toString(),
			end: nextStart.add({ minutes: durationMinutes }).toString(),
			dayIndex: to.dayIndex,
			title: original.title,
			calendarId: original.calendarId
		};
	}

	function handlePointerEffects(effects: PointerEffect[]): void {
		for (const effect of effects) {
			if (effect.type === 'click') {
				if (effect.gesture.target.kind !== 'empty') {
					openItem(itemById(effect.gesture.target.itemId));
				} else {
					const position = pointerPositionAt(effect.gesture.start);
					if (position) {
						openDraft(
							visibleRange.start.toPlainDate().add({ days: position.dayIndex }),
							position.minute,
							position.allDay
						);
					}
				}
			} else if (effect.type === 'start' || effect.type === 'preview') {
				const values = gestureValues(effect.gesture);
				pointerPreview = values;
			} else if (effect.type === 'commit') {
				stopEdgeAutoScroll();
				suppressClick = true;
				window.setTimeout(() => (suppressClick = false), 0);
				const values = gestureValues(effect.gesture);
				pointerPreview = null;
				if (!values) {
					itemState.notice = 'Could not determine the drop position';
					continue;
				}
				if (values.itemId) {
					const item = itemById(values.itemId);
					void itemStore
						.update(item.id, {
							scope: effect.scope,
							etag: item.etag,
							allDay: values.allDay,
							start: values.start,
							end: values.end
						})
						.catch((error: unknown) => {
							itemState.notice =
								error instanceof Error
									? error.message
									: 'Could not save calendar item';
						});
				} else {
					void createPointerDraft(values);
				}
			} else if (effect.type === 'cancel') {
				stopEdgeAutoScroll();
				pointerPreview = null;
			}
		}
	}

	function stopEdgeAutoScroll(): void {
		if (autoScrollFrame !== null) cancelAnimationFrame(autoScrollFrame);
		autoScrollFrame = null;
		pointerClientY = null;
	}

	function scheduleEdgeAutoScroll(): void {
		if (
			autoScrollFrame !== null ||
			pointerState.phase !== 'active' ||
			pointerClientY === null ||
			!scrollElement
		) {
			return;
		}
		autoScrollFrame = requestAnimationFrame(() => {
			autoScrollFrame = null;
			if (pointerState.phase !== 'active' || pointerClientY === null) return;
			const bounds = scrollElement.getBoundingClientRect();
			const edgeSize = 48;
			let delta = 0;
			if (pointerClientY < bounds.top + edgeSize) {
				delta = -Math.min(
					20,
					Math.ceil((bounds.top + edgeSize - pointerClientY) / 3)
				);
			} else if (pointerClientY > bounds.bottom - edgeSize) {
				delta = Math.min(
					20,
					Math.ceil((pointerClientY - (bounds.bottom - edgeSize)) / 3)
				);
			}
			if (delta === 0) return;
			const previousScrollTop = scrollElement.scrollTop;
			scrollElement.scrollTop += delta;
			if (scrollElement.scrollTop === previousScrollTop) return;
			dispatchPointer({
				type: 'move',
				pointerId: pointerState.pointerId,
				point: { x: pointerState.current.x, y: pointerState.current.y }
			});
			scheduleEdgeAutoScroll();
		});
	}

	function dispatchPointer(input: PointerInput): void {
		const transition = transitionPointer(pointerState, input);
		pointerState = transition.state;
		handlePointerEffects(transition.effects);
	}

	function createPointerDraft(
		values: NonNullable<typeof pointerPreview>
	): void {
		selectedItem = null;
		editorTitle = values.title;
		editorCalendarId = values.calendarId;
		editorKind = 'event';
		editorAllDay = values.allDay;
		editorStart = values.allDay
			? values.start
			: Temporal.ZonedDateTime.from(values.start)
					.withTimeZone(displayZone)
					.toPlainDateTime()
					.toString()
					.slice(0, 16);
		editorEnd = values.allDay
			? values.end
			: Temporal.ZonedDateTime.from(values.end)
					.withTimeZone(displayZone)
					.toPlainDateTime()
					.toString()
					.slice(0, 16);
		editorError = null;
		editorOpen = true;
	}

	function handlePointerDown(event: PointerEvent): void {
		if (event.button !== 0 || pointerState.phase !== 'idle') return;
		const target = pointerTargetAt(event);
		if (!target) return;
		if (event.pointerType === 'touch') {
			touchOrigin = {
				pointerId: event.pointerId,
				x: event.clientX,
				y: event.clientY,
				target
			};
			touchLongPress = window.setTimeout(() => {
				const origin = touchOrigin;
				if (!origin || !calendarPanel) return;
				calendarPanel.setPointerCapture(origin.pointerId);
				dispatchPointer({
					type: 'down',
					pointerId: origin.pointerId,
					point: { x: origin.x, y: origin.y },
					target
				});
				touchOrigin = null;
				touchLongPress = null;
			}, 300);
			return;
		}
		event.preventDefault();
		calendarPanel.setPointerCapture(event.pointerId);
		pointerClientY = event.clientY;
		dispatchPointer({
			type: 'down',
			target,
			pointerId: event.pointerId,
			point: { x: event.clientX, y: event.clientY },
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey
		});
	}

	function handlePointerMove(event: PointerEvent): void {
		if (touchOrigin && event.pointerId === touchOrigin.pointerId) {
			const distance = Math.hypot(
				event.clientX - touchOrigin.x,
				event.clientY - touchOrigin.y
			);
			if (distance > 4 && touchLongPress !== null) {
				window.clearTimeout(touchLongPress);
				touchLongPress = null;
				touchOrigin = null;
				return;
			}
		}
		if (pointerState.phase === 'idle') return;
		dispatchPointer({
			type: 'move',
			pointerId: event.pointerId,
			point: { x: event.clientX, y: event.clientY },
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey
		});
		pointerClientY = event.clientY;
		scheduleEdgeAutoScroll();
	}

	function handlePointerUp(event: PointerEvent): void {
		if (touchLongPress !== null) {
			window.clearTimeout(touchLongPress);
			touchLongPress = null;
		}
		if (touchOrigin) {
			touchOrigin = null;
			return;
		}
		stopEdgeAutoScroll();
		if (pointerState.phase === 'idle') return;
		dispatchPointer({
			type: 'up',
			pointerId: event.pointerId,
			point: { x: event.clientX, y: event.clientY },
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey
		});
		if (calendarPanel.hasPointerCapture(event.pointerId)) {
			calendarPanel.releasePointerCapture(event.pointerId);
		}
	}

	function handlePointerCancel(event: PointerEvent): void {
		if (touchLongPress !== null) window.clearTimeout(touchLongPress);
		touchLongPress = null;
		touchOrigin = null;
		stopEdgeAutoScroll();
		if (pointerState.phase === 'idle') return;
		dispatchPointer({
			type: 'cancel',
			pointerId: event.pointerId,
			point: { x: event.clientX, y: event.clientY }
		});
	}

	onMount(() => {
		mounted = true;
		void loadCalendars();
		try {
			const storedZoom = Number(localStorage.getItem('zkoyomi.pxPerMin'));
			if (Number.isFinite(storedZoom) && storedZoom >= 0.5 && storedZoom <= 4) {
				pxPerMin = storedZoom;
			}
		} catch (error) {
			itemState.notice =
				error instanceof Error
					? error.message
					: 'Could not restore calendar zoom';
		}
		const minuteTimer = window.setInterval(() => {
			now = Temporal.Now.zonedDateTimeISO(displayZone);
		}, 60_000);
		const pollTimer = window.setInterval(() => {
			if (document.visibilityState === 'visible') {
				void loadVisibleItems().catch(() => undefined);
			}
		}, 60_000);
		const refreshOnFocus = () => {
			if (document.visibilityState === 'visible') {
				void loadVisibleItems().catch(() => undefined);
			}
		};
		window.addEventListener('focus', refreshOnFocus);
		window.addEventListener('keydown', handleKeydown);
		requestAnimationFrame(scrollToInitialPosition);
		return () => {
			window.clearInterval(minuteTimer);
			window.clearInterval(pollTimer);
			if (zoomFrame !== null) cancelAnimationFrame(zoomFrame);
			stopEdgeAutoScroll();
			window.removeEventListener('focus', refreshOnFocus);
			window.removeEventListener('keydown', handleKeydown);
			unsubscribe();
		};
	});

	$effect(() => {
		if (!mounted) return;
		const range = visibleRange;
		const prefetchRange = getPrefetchRange(
			range.start,
			range.end,
			viewMode === 'week' ? 7 : 1
		);
		untrack(() => {
			void itemStore.load(prefetchRange).catch(() => undefined);
		});
		initialScrollApplied = false;
		requestAnimationFrame(scrollToInitialPosition);
	});
</script>

<svelte:head>
	<title>{rangeTitle} · ZKoyomi</title>
	<meta
		name="description"
		content="A simple calendar and task app that brings your schedule together."
	/>
</svelte:head>

<main class="calendar-app">
	<header class="toolbar">
		<a class="brand" href={resolve('/')} aria-label="ZKoyomi home">ZKoyomi</a>
		<div class="toolbar-navigation">
			<button
				class="icon-button"
				aria-label="Previous range"
				onclick={() => navigate(-1)}
			>
				‹
			</button>
			<button class="today-button" onclick={goToday}>Today</button>
			<button
				class="icon-button"
				aria-label="Next range"
				onclick={() => navigate(1)}
			>
				›
			</button>
			<h1>{rangeTitle}</h1>
		</div>
		<div class="view-switch" aria-label="Calendar view">
			<button
				class:active={viewMode === 'week'}
				onclick={() => (viewMode = 'week')}
			>
				Week
			</button>
			<button
				class:active={viewMode === 'day'}
				onclick={() => (viewMode = 'day')}
			>
				Day
			</button>
		</div>
	</header>

	<div class="workspace">
		<aside class="sidebar" aria-label="Calendars">
			<button class="create-button" onclick={() => openDraft()}>
				＋ Create
			</button>
			<h2>Calendars</h2>
			{#if visibilityError}
				<p class="inline-error">{visibilityError}</p>
			{/if}
			{#each sources as source (source.id)}
				<section class="calendar-source">
					<h3>{source.name}</h3>
					{#each calendars.filter((calendar) => calendar.sourceId === source.id) as calendar (calendar.id)}
						<label class="calendar-toggle">
							<input
								type="checkbox"
								checked={calendar.visible}
								onchange={() => toggleCalendar(calendar.id)}
							/>
							<span class="calendar-dot" style:--calendar-color={calendar.color}
							></span>
							<span>{calendar.name}</span>
						</label>
					{/each}
				</section>
			{/each}
		</aside>

		<section
			class="calendar-panel"
			aria-label="Calendar"
			bind:this={calendarPanel}
			onpointerdown={handlePointerDown}
			onpointermove={handlePointerMove}
			onpointerup={handlePointerUp}
			onpointercancel={handlePointerCancel}
			onlostpointercapture={handlePointerCancel}
		>
			{#if itemState.error || itemState.notice}
				<div class="notice" role="status">
					{itemState.notice ?? itemState.error}
				</div>
			{/if}
			{#if itemState.loading && itemState.items.length === 0}
				<div class="loading" role="status">Loading calendars…</div>
			{/if}
			<div class="day-heading-grid" style={`--day-count:${dayDates.length}`}>
				<div class="axis-heading"></div>
				{#each dayDates as date (date.toString())}
					<div class:today={date.toString() === today} class="day-heading">
						<span>{formatDayLabel(date)}</span>
						<strong>{formatDayNumber(date)}</strong>
					</div>
				{/each}
			</div>

			<div
				class="all-day-grid"
				style={`--day-count:${dayDates.length}; --row-count:${Math.max(1, allDayLayout.visibleRowCount)}`}
			>
				<div class="all-day-label">All day</div>
				{#each dayDates as date, dayIndex (date.toString())}
					<button
						class="all-day-cell"
						data-day-index={dayIndex}
						style={`grid-column:${dayIndex + 2}; grid-row:1 / span ${Math.max(1, allDayLayout.visibleRowCount)}`}
						aria-label={`Create all-day entry on ${date.toString()}`}
						onclick={() => openDraft(date, undefined, true)}
					></button>
				{/each}
				{#each visibleAllDayBars as bar (`${bar.itemId}:${bar.startDayIndex}`)}
					{@const item = itemById(bar.itemId)}
					<button
						class="item-chip all-day-bar"
						data-item-id={bar.itemId}
						class:completed={item.task?.status === 'COMPLETED'}
						class:dragging={pointerPreview?.itemId === item.id}
						style={`--calendar-color:${calendarColor(item.calendarId)}; grid-column:${bar.startDayIndex + 2} / ${bar.endDayIndex + 2}; grid-row:${bar.row + 1};`}
						onclick={(event) => openItem(item, event)}
						title={item.title}
					>
						{#if bar.continuesLeft}<span
								aria-label="Continues before visible range"
							>
								‹
							</span>{/if}
						{item.title || '(No title)'}
						{#if bar.continuesRight}<span
								aria-label="Continues after visible range"
							>
								›
							</span>{/if}
					</button>
				{/each}
				{#if previewBar}
					<div
						class="all-day-ghost"
						style={`grid-column:${previewBar.startDayIndex + 2} / ${previewBar.endDayIndex + 2}; grid-row:1`}
					>
						{pointerPreview?.title || 'New entry'}
					</div>
				{/if}
				{#each allDayLayout.overflowCounts as count, dayIndex (dayIndex)}
					{#if count > 0}
						<button
							class="overflow-button"
							style={`grid-column:${dayIndex + 2}; grid-row:${Math.max(1, allDayLayout.visibleRowCount)}`}
							onclick={() =>
								(overflowDay = overflowDay === dayIndex ? null : dayIndex)}
						>
							+{count} more
						</button>
					{/if}
				{/each}
				{#if overflowDay !== null}
					<div
						class="overflow-popover"
						style={`grid-column:${overflowDay + 2}; grid-row:${Math.max(1, allDayLayout.visibleRowCount) + 1}`}
					>
						<button
							class="overflow-close"
							aria-label="Close overflow items"
							onclick={() => (overflowDay = null)}
						>
							×
						</button>
						{#each hiddenAllDayItemsForDay(overflowDay) as item (item.id)}
							<button
								class="item-chip"
								data-item-id={item.id}
								style:--calendar-color={calendarColor(item.calendarId)}
								onclick={(event) => openItem(item, event)}
							>
								{item.title || '(No title)'}
							</button>
						{/each}
					</div>
				{/if}
			</div>

			<div
				class="time-scroll"
				bind:this={scrollElement}
				onwheel={handleZoomWheel}
			>
				<div
					class="time-grid"
					bind:this={gridRoot}
					style={`--day-count:${dayDates.length}; --px-per-min:${pxPerMin}`}
				>
					<div class="time-axis">
						{#each Array.from({ length: 24 }, (_, hour) => hour) as hour (hour)}
							{#if pxPerMin >= 0.75 || hour % 2 === 0}
								<div class="hour-label" style={`--hour:${hour}`}>
									{hour === 0
										? ''
										: new Intl.DateTimeFormat(undefined, {
												hour: 'numeric',
												hour12: true
											}).format(new Date(2000, 0, 1, hour))}
								</div>
							{/if}
						{/each}
					</div>
					{#each dayDates as date, dayIndex (date.toString())}
						{@const timePreview = timedPreviewForDay(date)}
						<div
							class:today={date.toString() === today}
							class="day-column"
							data-day-index={dayIndex}
						>
							<button
								class="create-space"
								data-day-index={dayIndex}
								aria-label={`Create entry on ${date.toString()}`}
								onclick={(event) => createAtPointer(date, event)}
							></button>
							{#each timedBlocksForDay(dayIndex) as block (`${block.item.id}:${block.startMinute}`)}
								<button
									class="timed-item"
									data-item-id={block.item.id}
									class:completed={block.item.task?.status === 'COMPLETED'}
									class:dragging={pointerPreview?.itemId === block.item.id}
									style={`--calendar-color:${calendarColor(block.item.calendarId)}; --top-min:${block.top}; --height-min:${block.height}; --left-frac:${block.leftFraction}; --width-frac:${block.widthFraction};`}
									title={block.item.title}
									onclick={(event) => openItem(block.item, event)}
								>
									{#if block.item.kind === 'task' && !block.item.readOnly}
										<input
											type="checkbox"
											checked={block.item.task?.status === 'COMPLETED'}
											aria-label={`Complete ${block.item.title}`}
											onclick={(event) => event.stopPropagation()}
											onchange={(event) =>
												void toggleTaskCompletion(block.item, event)}
										/>
									{/if}
									<span>{block.item.title || '(No title)'}</span>
								</button>
							{/each}
							{#if timePreview}
								<div
									class="timed-ghost"
									style={`--top-min:${timePreview.top}; --height-min:${timePreview.height};`}
								>
									{pointerPreview?.title || 'New entry'}
								</div>
							{/if}
							{#if date.toString() === today}
								<div
									class="current-time"
									style={`--current-minute:${currentMinute}`}
								></div>
							{/if}
						</div>
					{/each}
				</div>
			</div>
			<footer class="zoom-controls" aria-label="Calendar zoom">
				<button
					aria-label="Zoom out"
					onclick={() => setPxPerMin(pxPerMin / 1.2)}
				>
					−
				</button>
				<span>{Math.round(pxPerMin * 100)}%</span>
				<button
					aria-label="Zoom in"
					onclick={() => setPxPerMin(pxPerMin * 1.2)}
				>
					＋
				</button>
			</footer>
		</section>
	</div>

	{#if editorOpen}
		<div
			class="panel-backdrop"
			role="presentation"
			onclick={() => (editorOpen = false)}
		></div>
		<aside class="entry-panel" aria-label="Entry editor">
			<div class="entry-panel-heading">
				<h2>{selectedItem ? 'Edit entry' : 'New entry'}</h2>
				<button
					class="icon-button"
					aria-label="Close entry panel"
					onclick={() => (editorOpen = false)}
				>
					×
				</button>
			</div>
			<form
				class="entry-form"
				onsubmit={(event) => {
					event.preventDefault();
					void saveEntry();
				}}
			>
				<label>
					<span>Title</span>
					<input
						bind:value={editorTitle}
						disabled={selectedItem?.readOnly ?? false}
					/>
				</label>
				{#if !selectedItem}
					<label>
						<span>Type</span>
						<select bind:value={editorKind}>
							<option value="event">Event</option>
							<option value="task">Task</option>
						</select>
					</label>
				{/if}
				<label>
					<span>Calendar</span>
					<select
						bind:value={editorCalendarId}
						disabled={selectedItem?.readOnly ?? false}
					>
						{#each editorCalendars.filter((calendar) => (calendar.id === selectedItem?.calendarId || !calendar.readOnly) && (editorKind === 'event' ? calendar.supports.events : calendar.supports.tasks)) as calendar (calendar.id)}
							<option value={calendar.id}>{calendar.name}</option>
						{/each}
					</select>
				</label>
				<label class="all-day-toggle">
					<input
						type="checkbox"
						checked={editorAllDay}
						disabled={selectedItem?.readOnly ?? false}
						onchange={(event) =>
							changeEditorAllDay(event.currentTarget.checked)}
					/>
					<span>All day</span>
				</label>
				<label>
					<span>Starts</span>
					<input
						type={editorAllDay ? 'date' : 'datetime-local'}
						bind:value={editorStart}
						disabled={selectedItem?.readOnly ?? false}
					/>
				</label>
				<label>
					<span>Ends {editorAllDay ? '(exclusive)' : ''}</span>
					<input
						type={editorAllDay ? 'date' : 'datetime-local'}
						bind:value={editorEnd}
						disabled={selectedItem?.readOnly ?? false}
					/>
				</label>
				{#if editorKind === 'task' && (selectedItem?.task || !selectedItem)}
					<label class="all-day-toggle">
						<input
							type="checkbox"
							bind:checked={editorCompleted}
							disabled={selectedItem?.readOnly ?? false}
						/>
						<span>Completed</span>
					</label>
				{/if}
				{#if editorError}
					<p class="inline-error" role="alert">{editorError}</p>
				{/if}
				<div class="entry-actions">
					{#if selectedItem && !selectedItem.readOnly}
						<button
							type="button"
							class="delete-button"
							onclick={() => void deleteSelectedItem()}
						>
							Delete entry
						</button>
					{/if}
					<button
						type="submit"
						class="save-button"
						disabled={selectedItem?.readOnly ?? false}
					>
						Save
					</button>
				</div>
			</form>
		</aside>
	{/if}
</main>

<style>
	.calendar-app {
		--px-per-min: 1;
		min-height: 100vh;
		color: var(--text);
		background: var(--surface-canvas);
	}

	.toolbar {
		position: sticky;
		z-index: 5;
		top: 0;
		display: flex;
		height: 64px;
		align-items: center;
		gap: 28px;
		border-bottom: 1px solid var(--border);
		padding: 0 22px;
		background: var(--surface);
	}

	.brand {
		color: var(--text);
		font-size: 18px;
		font-weight: 650;
		text-decoration: none;
	}

	.toolbar-navigation {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.toolbar-navigation h1 {
		min-width: 230px;
		margin: 0 0 0 10px;
		font-size: 17px;
		font-weight: 600;
	}

	button {
		color: inherit;
		font: inherit;
	}

	.icon-button,
	.today-button,
	.view-switch button,
	.zoom-controls button {
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		background: var(--surface);
		cursor: pointer;
	}

	.icon-button {
		width: 32px;
		height: 32px;
		font-size: 20px;
		line-height: 1;
	}

	.today-button {
		height: 32px;
		padding: 0 12px;
		font-size: 13px;
	}

	.view-switch {
		display: flex;
		gap: 2px;
		margin-left: auto;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 2px;
	}

	.view-switch button {
		border: 0;
		padding: 6px 12px;
		font-size: 13px;
	}

	.view-switch button.active {
		background: var(--surface-raised);
		color: var(--accent);
		font-weight: 600;
	}

	.workspace {
		display: grid;
		min-height: calc(100vh - 65px);
		grid-template-columns: 220px minmax(0, 1fr);
	}

	.sidebar {
		border-right: 1px solid var(--border);
		padding: 20px 14px;
		background: var(--surface);
	}

	.sidebar h2 {
		margin: 26px 0 14px 8px;
		color: var(--text-muted);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.create-button {
		width: 100%;
		border: 1px solid var(--border);
		border-radius: 999px;
		padding: 10px 14px;
		background: var(--surface);
		cursor: pointer;
		text-align: left;
	}

	.calendar-source {
		margin: 0 0 20px;
	}

	.calendar-source h3 {
		margin: 0 0 8px 8px;
		font-size: 13px;
		font-weight: 600;
	}

	.calendar-toggle {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 7px 8px;
		font-size: 13px;
		cursor: pointer;
	}

	.calendar-toggle input {
		accent-color: var(--calendar-color);
	}

	.calendar-dot {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--calendar-color);
	}

	.calendar-panel {
		position: relative;
		min-width: 0;
		overflow: hidden;
		background: var(--surface);
	}

	.day-heading-grid,
	.all-day-grid,
	.time-grid {
		display: grid;
		grid-template-columns: 58px repeat(var(--day-count), minmax(0, 1fr));
	}

	.day-heading-grid {
		position: sticky;
		z-index: 4;
		top: 0;
		height: 58px;
		border-bottom: 1px solid var(--border);
		background: var(--surface);
	}

	.axis-heading,
	.day-heading {
		border-right: 1px solid var(--border);
	}

	.day-heading {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		font-size: 12px;
		color: var(--text-muted);
	}

	.day-heading strong {
		display: grid;
		width: 28px;
		height: 28px;
		place-items: center;
		border-radius: 50%;
		color: var(--text);
		font-size: 13px;
	}

	.day-heading.today strong {
		background: var(--accent);
		color: white;
	}

	.all-day-grid {
		position: relative;
		grid-template-rows: repeat(var(--row-count), minmax(25px, auto));
		border-bottom: 1px solid var(--border-strong);
		background: var(--surface);
	}

	.all-day-label,
	.all-day-cell {
		border-right: 1px solid var(--border);
	}

	.all-day-label {
		z-index: 1;
		grid-row: 1 / span var(--row-count);
		padding: 5px 4px;
		color: var(--text-muted);
		font-size: 10px;
		text-align: right;
	}

	.all-day-cell {
		border: 0;
		border-right: 1px solid var(--border);
		padding: 0;
		background: transparent;
		cursor: pointer;
	}

	.item-chip {
		z-index: 2;
		min-width: 0;
		overflow: hidden;
		border: 0;
		border-left: 3px solid var(--calendar-color);
		border-radius: 3px;
		margin: 2px;
		padding: 3px 5px;
		background: color-mix(in srgb, var(--calendar-color) 20%, var(--surface));
		font-size: 11px;
		text-align: left;
		text-overflow: ellipsis;
		white-space: nowrap;
		cursor: pointer;
	}

	.all-day-bar {
		align-self: center;
		height: 22px;
	}

	.all-day-ghost,
	.timed-ghost {
		z-index: 4;
		overflow: hidden;
		border: 1px dashed var(--accent);
		border-radius: 3px;
		padding: 4px;
		background: color-mix(in srgb, var(--accent) 18%, var(--surface));
		color: var(--text);
		font-size: 11px;
		pointer-events: none;
	}

	.all-day-ghost {
		align-self: center;
		height: 22px;
		margin: 2px;
	}

	.timed-ghost {
		position: absolute;
		top: calc(var(--top-min) * 1px * var(--px-per-min));
		left: 3px;
		width: calc(100% - 6px);
		height: calc(var(--height-min) * 1px * var(--px-per-min));
	}

	.dragging {
		opacity: 0.3;
	}

	.overflow-button {
		z-index: 3;
		align-self: center;
		justify-self: start;
		border: 0;
		padding: 3px 6px;
		background: transparent;
		color: var(--text-muted);
		font-size: 10px;
		cursor: pointer;
	}

	.overflow-popover {
		position: relative;
		z-index: 6;
		display: flex;
		max-height: 180px;
		flex-direction: column;
		gap: 3px;
		overflow-y: auto;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 22px 4px 4px;
		background: var(--surface-raised);
		box-shadow: 0 4px 16px rgb(0 0 0 / 14%);
	}

	.overflow-close {
		position: absolute;
		top: 2px;
		right: 4px;
		border: 0;
		background: transparent;
		cursor: pointer;
	}

	.time-scroll {
		height: calc(100vh - 205px);
		min-height: 360px;
		overflow: auto;
		overscroll-behavior: contain;
	}

	.time-grid {
		position: relative;
		min-height: calc(1440px * var(--px-per-min));
	}

	.time-axis,
	.day-column {
		position: relative;
		min-height: calc(1440px * var(--px-per-min));
	}

	.time-axis {
		border-right: 1px solid var(--border);
		background: var(--surface);
	}

	.hour-label {
		position: absolute;
		top: calc(var(--hour) * 60px * var(--px-per-min) - 7px);
		right: 7px;
		color: var(--text-muted);
		font-size: 10px;
		line-height: 14px;
	}

	.day-column {
		border-right: 1px solid var(--border);
		background-image: repeating-linear-gradient(
			to bottom,
			transparent 0,
			transparent calc(30px * var(--px-per-min) - 1px),
			var(--border) calc(30px * var(--px-per-min) - 1px),
			var(--border) calc(30px * var(--px-per-min))
		);
	}

	.create-space {
		position: absolute;
		z-index: 0;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
		padding: 0;
		background: transparent;
		cursor: crosshair;
	}

	.day-column.today {
		background-color: color-mix(in srgb, var(--accent) 3%, var(--surface));
	}

	.timed-item {
		position: absolute;
		z-index: 1;
		top: calc(var(--top-min) * 1px * var(--px-per-min));
		left: calc(var(--left-frac) * 100% + 3px);
		display: flex;
		width: calc(var(--width-frac) * 100% - 6px);
		height: calc(var(--height-min) * 1px * var(--px-per-min));
		min-height: 18px;
		align-items: flex-start;
		gap: 4px;
		overflow: hidden;
		border: 0;
		border-left: 3px solid var(--calendar-color);
		border-radius: 3px;
		padding: 4px;
		background: color-mix(in srgb, var(--calendar-color) 20%, var(--surface));
		text-align: left;
		cursor: pointer;
	}

	.timed-item span {
		overflow: hidden;
		font-size: 11px;
		font-weight: 600;
		text-overflow: ellipsis;
	}

	.timed-item input {
		margin: 0;
		accent-color: var(--accent);
	}

	.completed {
		opacity: 0.55;
		text-decoration: line-through;
	}

	.current-time {
		position: absolute;
		z-index: 2;
		top: calc(var(--current-minute) * 1px * var(--px-per-min));
		right: 0;
		left: 0;
		height: 2px;
		background: #d34b4b;
		pointer-events: none;
	}

	.notice,
	.loading,
	.inline-error {
		padding: 9px 14px;
		color: var(--text-muted);
		font-size: 12px;
	}

	.notice {
		background: color-mix(in srgb, #d34b4b 12%, var(--surface));
		color: var(--text);
	}

	.inline-error {
		color: #c34343;
	}

	.zoom-controls {
		position: absolute;
		z-index: 3;
		right: 20px;
		bottom: 14px;
		display: flex;
		align-items: center;
		gap: 8px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 4px;
		background: var(--surface);
		font-size: 11px;
	}

	.zoom-controls button {
		width: 25px;
		height: 25px;
	}

	.panel-backdrop {
		position: fixed;
		z-index: 8;
		inset: 0;
		background: rgb(0 0 0 / 20%);
	}

	.entry-panel {
		position: fixed;
		z-index: 9;
		top: 0;
		right: 0;
		bottom: 0;
		width: min(390px, 100vw);
		padding: 22px;
		background: var(--surface);
		box-shadow: 0 0 32px rgb(0 0 0 / 16%);
	}

	.entry-panel-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.entry-panel-heading h2 {
		margin: 0;
		font-size: 18px;
	}

	.entry-form {
		display: flex;
		flex-direction: column;
		gap: 16px;
		margin-top: 24px;
	}

	.entry-form label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		color: var(--text-muted);
		font-size: 12px;
	}

	.entry-form input:not([type='checkbox']),
	.entry-form select {
		min-width: 0;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 9px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 13px;
	}

	.entry-form .all-day-toggle {
		flex-direction: row;
		align-items: center;
		color: var(--text);
	}

	.entry-form .all-day-toggle input {
		accent-color: var(--accent);
	}

	.entry-actions {
		display: flex;
		justify-content: space-between;
		gap: 10px;
		margin-top: 10px;
	}

	.save-button {
		margin-left: auto;
		border: 0;
		border-radius: var(--radius-small);
		padding: 8px 18px;
		background: var(--accent);
		color: white;
		cursor: pointer;
	}

	.save-button:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.delete-button {
		margin-top: 24px;
		border: 1px solid var(--border);
		border-radius: var(--radius-small);
		padding: 8px 12px;
		background: var(--surface);
		color: #b54141;
		cursor: pointer;
	}

	@media (max-width: 760px) {
		.toolbar {
			gap: 10px;
			padding: 0 10px;
		}

		.toolbar-navigation {
			gap: 4px;
		}

		.toolbar-navigation h1 {
			min-width: 0;
			font-size: 13px;
		}

		.workspace {
			grid-template-columns: 0 minmax(0, 1fr);
		}

		.sidebar {
			display: none;
		}

		.day-heading-grid,
		.all-day-grid,
		.time-grid {
			grid-template-columns: 42px repeat(var(--day-count), minmax(90px, 1fr));
		}

		.calendar-panel {
			overflow-x: auto;
		}

		.time-scroll {
			height: calc(100vh - 185px);
		}

		.day-heading-grid,
		.all-day-grid,
		.time-grid {
			min-width: 520px;
		}
	}
</style>
