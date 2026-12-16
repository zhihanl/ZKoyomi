import { Temporal } from 'temporal-polyfill';
import type {
	CalendarItem,
	DeleteScope,
	PlainDate,
	ZonedDateTime
} from '../types.js';
import { isRecurring } from '../recurrence.js';
import { snapToStep, toDisplayZone } from '../time.js';
import {
	initialPointerState,
	transitionPointer,
	type PointerEffect,
	type PointerInput,
	type PointerState,
	type PointerTarget
} from './pointer.js';
import {
	applyZoomBatch,
	clampZoom,
	zoomLimits,
	MAX_PX_PER_MIN,
	type ZoomInput
} from './zoom.js';
import { startSwipe, trackSwipe, type SwipeTracker } from './swipe.js';

/** A drag, resize, or creation in progress, rendered as a ghost on the grid. */
export interface PointerPreview {
	itemId: string | null;
	allDay: boolean;
	start: string;
	end: string;
	dayIndex: number;
	title: string;
	calendarId: string;
}

/** What the gesture controller reads from and asks of the calendar shell. */
export interface GestureHost {
	readonly scrollElement: HTMLDivElement;
	readonly gridRoot: HTMLDivElement;
	readonly calendarPanel: HTMLElement;
	readonly snapMinutes: number;
	readonly displayZone: string;
	/** First date of the visible range. */
	readonly visibleStart: PlainDate;
	readonly items: readonly CalendarItem[];
	readonly settingsOpen: boolean;
	itemById(itemId: string): CalendarItem;
	inAllDayRow(item: Pick<CalendarItem, 'allDay' | 'start' | 'end'>): boolean;
	writableCalendarId(): string;
	navigate(direction: -1 | 1): void;
	openItem(item: CalendarItem): void;
	setEditorAnchor(anchor: HTMLElement | null): void;
	openDraft(
		date: PlainDate,
		minute: number,
		allDay: boolean,
		anchor: HTMLElement | null
	): void;
	openPointerDraft(values: PointerPreview): void;
	updateItem(
		item: CalendarItem,
		patch: {
			scope: 'series' | 'occurrence';
			etag: string | null;
			seriesEtag?: string | null;
			allDay: boolean;
			start: string;
			end: string;
		}
	): Promise<unknown>;
	chooseRecurrenceScope(deleting: boolean): Promise<DeleteScope | null>;
	notify(message: string): void;
}

/**
 * Owns every pointer and touch interaction on the time grid: zoom by wheel
 * and pinch, swipe navigation, long-press editing on touch, drag to create,
 * move and resize with edge auto-scroll, and the preview ghost they draw.
 * Rendering, item persistence, and the editor stay with the host.
 */
export function createGridGestures(host: GestureHost) {
	let pxPerMin = $state(1);
	let zoomQueue: ZoomInput[] = [];
	let zoomFrame: number | null = null;
	let pinchActive = false;
	let pinchSample: {
		ids: [number, number];
		distance: number;
		pointerY: number;
	} | null = null;
	let swipe: SwipeTracker | null = null;
	let pointerState: PointerState = initialPointerState;
	let pointerPreview = $state<PointerPreview | null>(null);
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
	// Creating from empty grid space requires a double click to avoid accidental drafts.
	const DOUBLE_CLICK_MS = 500;
	const DOUBLE_CLICK_DISTANCE_PX = 8;
	let lastEmptyClick: { time: number; x: number; y: number } | null = null;
	let miniDropDate = $state<string | null>(null);

	function cancelInteraction(): void {
		if (touchLongPress !== null) window.clearTimeout(touchLongPress);
		touchLongPress = null;
		touchOrigin = null;
		if (pointerState.phase !== 'idle') {
			const pointerId = pointerState.pointerId;
			dispatchPointer({ type: 'escape' });
			if (host.calendarPanel?.hasPointerCapture(pointerId))
				host.calendarPanel.releasePointerCapture(pointerId);
		}
		stopEdgeAutoScroll();
	}

	function handleZoomWheel(event: WheelEvent): void {
		if (
			(!event.ctrlKey && !event.metaKey) ||
			!event.cancelable ||
			!host.scrollElement
		)
			return;
		event.preventDefault();
		const unit =
			event.deltaMode === WheelEvent.DOM_DELTA_LINE
				? 16
				: event.deltaMode === WheelEvent.DOM_DELTA_PAGE
					? host.scrollElement.clientHeight
					: 1;
		queueZoom({
			deltaY: event.deltaY * unit,
			pointerY:
				event.clientY -
				host.scrollElement.getBoundingClientRect().top -
				host.scrollElement.clientTop,
			ctrlKey: event.ctrlKey,
			metaKey: event.metaKey
		});
	}

	function handleZoomTouchChange(event: TouchEvent): void {
		if (event.touches.length >= 2) {
			pinchActive = true;
			swipe = null;
			cancelInteraction();
			lastEmptyClick = null;
		}
		if (!pinchActive) {
			if (event.type === 'touchstart' && event.touches.length === 1) {
				const [touch] = Array.from(event.touches);
				swipe = startSwipe(touch.identifier, touch.clientX, touch.clientY);
			} else if (event.touches.length === 0) {
				swipe = null;
			}
			return;
		}
		if (event.cancelable) event.preventDefault();
		pinchSample = null;
		if (event.touches.length === 2 && event.type !== 'touchcancel') {
			const [first, second] = Array.from(event.touches);
			const distance = Math.hypot(
				second.clientX - first.clientX,
				second.clientY - first.clientY
			);
			if (distance > 0) {
				pinchSample = {
					ids: [first.identifier, second.identifier],
					distance,
					pointerY:
						(first.clientY + second.clientY) / 2 -
						host.scrollElement.getBoundingClientRect().top -
						host.scrollElement.clientTop
				};
			}
		}
		pinchActive = event.touches.length > 0;
	}

	function handleZoomTouchMove(event: TouchEvent): void {
		if (!pinchActive) {
			handleSwipeTouchMove(event);
			return;
		}
		if (event.cancelable) event.preventDefault();
		const previous = pinchSample;
		if (!previous || !event.cancelable) return;
		const touches = Array.from(event.touches);
		const first = touches.find((touch) => touch.identifier === previous.ids[0]);
		const second = touches.find(
			(touch) => touch.identifier === previous.ids[1]
		);
		if (!first || !second) return;
		const distance = Math.hypot(
			second.clientX - first.clientX,
			second.clientY - first.clientY
		);
		if (distance === 0) return;
		const pointerY =
			(first.clientY + second.clientY) / 2 -
			host.scrollElement.getBoundingClientRect().top -
			host.scrollElement.clientTop;
		queueZoom({
			scale: distance / previous.distance,
			previousPointerY: previous.pointerY,
			pointerY
		});
		pinchSample = { ...previous, distance, pointerY };
	}

	function handleSwipeTouchMove(event: TouchEvent): void {
		if (!swipe || event.touches.length !== 1) return;
		const [touch] = Array.from(event.touches);
		if (touch.identifier !== swipe.id) return;
		// A long press that has armed an edit, or an active drag, owns the finger.
		if (pointerState.phase !== 'idle') {
			swipe = null;
			return;
		}
		const decision = trackSwipe(swipe, touch.clientX, touch.clientY);
		swipe = decision.tracker;
		if (decision.claim && event.cancelable) event.preventDefault();
		if (decision.navigate !== null) host.navigate(decision.navigate);
	}

	function queueZoom(input: ZoomInput): void {
		zoomQueue.push(input);
		if (zoomFrame !== null) return;
		zoomFrame = requestAnimationFrame(() => {
			zoomFrame = null;
			const inputs = zoomQueue;
			zoomQueue = [];
			const next = applyZoomBatch(
				{ pxPerMin, scrollTop: host.scrollElement.scrollTop },
				inputs,
				zoomLimits(host.scrollElement.clientHeight)
			);
			pxPerMin = next.pxPerMin;
			host.gridRoot.style.setProperty('--px-per-min', String(next.pxPerMin));
			host.scrollElement.scrollTop = next.scrollTop;
			persistZoom(next.pxPerMin);
		});
	}

	function persistZoom(value: number): void {
		try {
			localStorage.setItem('zkoyomi.pxPerMin', String(value));
		} catch (error) {
			host.notify(
				error instanceof Error ? error.message : 'Could not save calendar zoom'
			);
		}
	}

	/** Raises the zoom when the grid's visible height outgrows the full day. */
	function enforceZoomFit(): void {
		if (
			!host.scrollElement ||
			!host.gridRoot ||
			host.scrollElement.clientHeight === 0
		)
			return;
		const next = clampZoom(
			pxPerMin,
			zoomLimits(host.scrollElement.clientHeight)
		);
		if (next === pxPerMin) return;
		const topMinute = host.scrollElement.scrollTop / pxPerMin;
		pxPerMin = next;
		host.gridRoot.style.setProperty('--px-per-min', String(next));
		host.scrollElement.scrollTop = topMinute * next;
		persistZoom(next);
	}

	function createAtPointer(date: PlainDate, event: MouseEvent): void {
		if (suppressClick) {
			suppressClick = false;
			event.preventDefault();
			return;
		}
		// Single taps are ignored; double taps (detail 2+) and keyboard activation (detail 0) create.
		if (event.detail === 1) return;
		const target = event.currentTarget;
		if (!(target instanceof HTMLElement)) return;
		const bounds = target.getBoundingClientRect();
		const minute = snapToStep(
			(event.clientY - bounds.top + (host.scrollElement?.scrollTop ?? 0)) /
				pxPerMin,
			host.snapMinutes
		);
		host.openDraft(date, Math.max(0, Math.min(1440, minute)), false, target);
	}

	function pointerPositionAt(point: { x: number; y: number }) {
		if (!host.calendarPanel || !host.scrollElement) return null;
		const dayCells = Array.from(
			host.calendarPanel.querySelectorAll<HTMLElement>('.all-day-cell')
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
		const scrollBounds = host.scrollElement.getBoundingClientRect();
		if (point.y < scrollBounds.top || point.y >= scrollBounds.bottom)
			return null;
		const columns = Array.from(
			host.calendarPanel.querySelectorAll<HTMLElement>('.day-column')
		);
		for (const column of columns) {
			const bounds = column.getBoundingClientRect();
			if (
				point.x >= bounds.left &&
				point.x < bounds.right &&
				point.y >= bounds.top &&
				point.y < bounds.bottom
			) {
				const minute = snapToStep(
					(point.y - bounds.top) / pxPerMin,
					host.snapMinutes
				);
				return {
					dayIndex: Number(column.dataset.dayIndex),
					minute: Math.max(0, Math.min(1440, minute)),
					allDay: false
				};
			}
		}
		return null;
	}

	function miniDateAt(point: { x: number; y: number }): PlainDate | null {
		const element = document
			.elementFromPoint(point.x, point.y)
			?.closest<HTMLElement>('[data-mini-date]');
		return element?.dataset.miniDate
			? Temporal.PlainDate.from(element.dataset.miniDate)
			: null;
	}

	function sidebarMoveValues(
		gesture: Extract<PointerState, { phase: 'active' }>,
		date: PlainDate
	) {
		if (gesture.operation !== 'move' || gesture.target.kind !== 'item')
			return null;
		const item = host.itemById(gesture.target.itemId);
		if (item.readOnly || !item.start || !item.end) return null;
		if (item.allDay) {
			const start = item.start as PlainDate;
			const end = item.end as PlainDate;
			return {
				itemId: item.id,
				allDay: true,
				start: date.toString(),
				end: date.add({ days: end.since(start).days }).toString(),
				dayIndex: 0,
				title: item.title,
				calendarId: item.calendarId
			};
		}
		const start = toDisplayZone(item.start as ZonedDateTime, host.displayZone);
		const end = toDisplayZone(item.end as ZonedDateTime, host.displayZone);
		const nextStart = date
			.toPlainDateTime(start.toPlainTime())
			.toZonedDateTime(host.displayZone);
		return {
			itemId: item.id,
			allDay: false,
			start: nextStart.toString(),
			end: nextStart.add(end.since(start, { largestUnit: 'hours' })).toString(),
			dayIndex: 0,
			title: item.title,
			calendarId: item.calendarId
		};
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
		const item = host.items.find((candidate) => candidate.id === itemId);
		if (!item) return { kind: 'empty' };
		const bounds = itemElement.getBoundingClientRect();
		const edgeDistance = 7;
		if (host.inAllDayRow(item)) {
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
		const date = host.visibleStart.add({ days: dayIndex });
		return date
			.toPlainDateTime('00:00')
			.add({ minutes: minute })
			.toZonedDateTime(host.displayZone);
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
				const startDate = host.visibleStart.add({ days: firstDay });
				return {
					itemId: null,
					allDay: true,
					start: startDate.toString(),
					end: startDate.add({ days: lastDayExclusive - firstDay }).toString(),
					dayIndex: firstDay,
					title: '',
					calendarId: host.writableCalendarId()
				};
			}
			if (from.allDay) {
				const start = instantOnGrid(to.dayIndex, to.minute);
				return {
					itemId: null,
					allDay: false,
					start: start.toString(),
					end: start
						.add({ minutes: Math.max(30, host.snapMinutes) })
						.toString(),
					dayIndex: to.dayIndex,
					title: '',
					calendarId: host.writableCalendarId()
				};
			}
			const startMinute = Math.min(from.minute, to.minute);
			const endMinute = Math.max(from.minute, to.minute);
			const start = instantOnGrid(to.dayIndex, startMinute);
			const end = instantOnGrid(
				to.dayIndex,
				endMinute <= startMinute ? startMinute + host.snapMinutes : endMinute
			);
			return {
				itemId: null,
				allDay: false,
				start: start.toString(),
				end: end.toString(),
				dayIndex: to.dayIndex,
				title: '',
				calendarId: host.writableCalendarId()
			};
		}

		if (gesture.target.kind === 'empty') return null;
		const original = host.itemById(gesture.target.itemId);
		const originalInAllDayRow = host.inAllDayRow(original);
		if (gesture.operation === 'resize') {
			if (original.allDay) {
				const originalStart = original.start as PlainDate;
				const end = host.visibleStart.add({ days: to.dayIndex + 1 });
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
			const start = toDisplayZone(
				original.start as ZonedDateTime,
				host.displayZone
			);
			const end = toDisplayZone(
				original.end as ZonedDateTime,
				host.displayZone
			);
			if (originalInAllDayRow) {
				// Multi-day bars resize by whole days, keeping the end clock time.
				const earliestEnd = start.toPlainDate().add({ days: 1 });
				const targetDate = host.visibleStart.add({ days: to.dayIndex });
				const endDate =
					Temporal.PlainDate.compare(targetDate, earliestEnd) < 0
						? earliestEnd
						: targetDate;
				return {
					itemId: original.id,
					allDay: false,
					start: start.toString(),
					end: endDate
						.toPlainDateTime(end.toPlainTime())
						.toZonedDateTime(host.displayZone)
						.toString(),
					dayIndex: to.dayIndex,
					title: original.title,
					calendarId: original.calendarId
				};
			}
			const target = instantOnGrid(to.dayIndex, to.minute);
			const minimumEnd = start.add({ minutes: host.snapMinutes });
			const nextStart =
				gesture.target.kind === 'edge' && gesture.target.edge === 'start'
					? target.toInstant().epochNanoseconds <
						end.toInstant().epochNanoseconds -
							BigInt(host.snapMinutes) * 60_000_000_000n
						? target
						: end.subtract({ minutes: host.snapMinutes })
					: start;
			const nextEnd =
				gesture.target.kind === 'edge' && gesture.target.edge === 'end'
					? target.toInstant().epochNanoseconds >
						start.toInstant().epochNanoseconds +
							BigInt(host.snapMinutes) * 60_000_000_000n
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
			const start = host.visibleStart.add({ days: to.dayIndex });
			if (originalInAllDayRow && !original.allDay) {
				// Multi-day bars move by whole days, keeping their clock times.
				const originalStart = toDisplayZone(
					original.start as ZonedDateTime,
					host.displayZone
				);
				const originalEnd = toDisplayZone(
					original.end as ZonedDateTime,
					host.displayZone
				);
				const deltaDays = originalStart.toPlainDate().until(start, {
					largestUnit: 'day'
				}).days;
				return {
					itemId: original.id,
					allDay: false,
					start: originalStart.add({ days: deltaDays }).toString(),
					end: originalEnd.add({ days: deltaDays }).toString(),
					dayIndex: to.dayIndex,
					title: original.title,
					calendarId: original.calendarId
				};
			}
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
		if (originalInAllDayRow) {
			const start = instantOnGrid(to.dayIndex, to.minute);
			return {
				itemId: original.id,
				allDay: false,
				start: start.toString(),
				end: start.add({ minutes: Math.max(30, host.snapMinutes) }).toString(),
				dayIndex: to.dayIndex,
				title: original.title,
				calendarId: original.calendarId
			};
		}
		const originalStart = toDisplayZone(
			original.start as ZonedDateTime,
			host.displayZone
		);
		const originalEnd = toDisplayZone(
			original.end as ZonedDateTime,
			host.displayZone
		);
		const deltaMinutes =
			(to.dayIndex - from.dayIndex) * 1440 + to.minute - from.minute;
		const candidateStart = originalStart
			.toPlainDateTime()
			.add({ minutes: deltaMinutes });
		const nextStart = candidateStart
			.toPlainDate()
			.toPlainDateTime('00:00')
			.add({
				minutes: snapToStep(
					candidateStart.hour * 60 + candidateStart.minute,
					host.snapMinutes
				)
			})
			.toZonedDateTime(host.displayZone);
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
					const { x, y } = effect.gesture.start;
					host.openItem(host.itemById(effect.gesture.target.itemId));
					host.setEditorAnchor(
						document
							.elementFromPoint(x, y)
							?.closest<HTMLElement>('[data-item-id]') ?? null
					);
				} else {
					const { x, y } = effect.gesture.start;
					const now = performance.now();
					const previous = lastEmptyClick;
					if (
						!previous ||
						now - previous.time > DOUBLE_CLICK_MS ||
						Math.hypot(x - previous.x, y - previous.y) >
							DOUBLE_CLICK_DISTANCE_PX
					) {
						lastEmptyClick = { time: now, x, y };
						continue;
					}
					lastEmptyClick = null;
					const position = pointerPositionAt(effect.gesture.start);
					if (position) {
						const anchorSelector = position.allDay
							? `.all-day-cell[data-day-index="${position.dayIndex}"]`
							: `.day-column[data-day-index="${position.dayIndex}"]`;
						host.openDraft(
							host.visibleStart.add({ days: position.dayIndex }),
							position.minute,
							position.allDay,
							host.calendarPanel.querySelector<HTMLElement>(anchorSelector)
						);
					}
				}
			} else if (effect.type === 'start' || effect.type === 'preview') {
				const miniDate = miniDateAt(effect.gesture.current);
				const miniValues = miniDate
					? sidebarMoveValues(effect.gesture, miniDate)
					: null;
				miniDropDate = miniValues ? miniDate!.toString() : null;
				const values = miniValues ? null : gestureValues(effect.gesture);
				pointerPreview = values;
			} else if (effect.type === 'commit') {
				stopEdgeAutoScroll();
				suppressClick = true;
				window.setTimeout(() => (suppressClick = false), 0);
				const miniDate = miniDateAt(effect.gesture.current);
				const values =
					(miniDate && sidebarMoveValues(effect.gesture, miniDate)) ??
					gestureValues(effect.gesture);
				miniDropDate = null;
				pointerPreview = null;
				if (!values) {
					host.notify('Could not determine the drop position');
					continue;
				}
				if (values.itemId) {
					const item = host.itemById(values.itemId);
					void (async () => {
						const scope = isRecurring(item)
							? await host.chooseRecurrenceScope(false)
							: 'series';
						if (!scope || scope === 'future') return;
						await host.updateItem(item, {
							scope,
							etag: item.etag,
							seriesEtag: item.seriesEtag,
							allDay: values.allDay,
							start: values.start,
							end: values.end
						});
					})().catch((error: unknown) => {
						host.notify(
							error instanceof Error
								? error.message
								: 'Could not save calendar item'
						);
					});
				} else {
					void host.openPointerDraft(values);
				}
			} else if (effect.type === 'cancel') {
				stopEdgeAutoScroll();
				pointerPreview = null;
				miniDropDate = null;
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
			!host.scrollElement
		) {
			return;
		}
		autoScrollFrame = requestAnimationFrame(() => {
			autoScrollFrame = null;
			if (pointerState.phase !== 'active' || pointerClientY === null) return;
			const bounds = host.scrollElement.getBoundingClientRect();
			if (
				pointerState.current.x < bounds.left ||
				pointerState.current.x >= bounds.right
			)
				return;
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
			const previousScrollTop = host.scrollElement.scrollTop;
			host.scrollElement.scrollTop += delta;
			if (host.scrollElement.scrollTop === previousScrollTop) return;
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

	function handlePointerDown(event: PointerEvent): void {
		if (pinchActive) return;
		if (event.pointerType === 'touch' && touchOrigin) {
			cancelInteraction();
			return;
		}
		if (
			event.target instanceof Element &&
			event.target.closest('.time-axis-header')
		)
			return;
		if (host.settingsOpen) return;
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
				if (!origin || !host.calendarPanel) return;
				host.calendarPanel.setPointerCapture(origin.pointerId);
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
		host.calendarPanel.setPointerCapture(event.pointerId);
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
		if (host.calendarPanel.hasPointerCapture(event.pointerId)) {
			host.calendarPanel.releasePointerCapture(event.pointerId);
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

	/** Installs the non-passive touch and resize listeners; returns the cleanup. */
	function attach(): () => void {
		const scroll = host.scrollElement;
		try {
			const storedZoom = Number(localStorage.getItem('zkoyomi.pxPerMin'));
			if (
				Number.isFinite(storedZoom) &&
				storedZoom > 0 &&
				storedZoom <= MAX_PX_PER_MIN
			) {
				pxPerMin = storedZoom;
			}
		} catch (error) {
			host.notify(
				error instanceof Error
					? error.message
					: 'Could not restore calendar zoom'
			);
		}
		const zoomFitObserver = new ResizeObserver(enforceZoomFit);
		zoomFitObserver.observe(scroll);
		// Non-passive touch listeners let iOS resize rows instead of zooming the page.
		const touchChanges = ['touchstart', 'touchend', 'touchcancel'] as const;
		for (const type of touchChanges)
			scroll.addEventListener(type, handleZoomTouchChange, { passive: false });
		scroll.addEventListener('touchmove', handleZoomTouchMove, {
			passive: false
		});
		// Older WebKit ignores touch-action for page pinch; its proprietary gesture events still cancel it.
		const cancelPageGesture = (event: Event) => event.preventDefault();
		const gestureTypes = ['gesturestart', 'gesturechange'] as const;
		for (const type of gestureTypes)
			document.addEventListener(type, cancelPageGesture, { passive: false });
		return () => {
			zoomFitObserver.disconnect();
			for (const type of touchChanges)
				scroll.removeEventListener(type, handleZoomTouchChange);
			scroll.removeEventListener('touchmove', handleZoomTouchMove);
			for (const type of gestureTypes)
				document.removeEventListener(type, cancelPageGesture);
			if (zoomFrame !== null) cancelAnimationFrame(zoomFrame);
			stopEdgeAutoScroll();
		};
	}

	/** True while a drag, resize, or creation gesture is in progress. */
	function gestureActive(): boolean {
		return pointerState.phase !== 'idle';
	}

	/** Cancels an in-progress gesture, as Escape does. */
	function cancelActiveGesture(): void {
		if (pointerState.phase !== 'idle') dispatchPointer({ type: 'escape' });
	}

	/**
	 * Reports and clears the click suppressed after a drag commit, so the
	 * item click that follows a drop does not open the editor.
	 */
	function consumeSuppressedClick(): boolean {
		if (!suppressClick) return false;
		suppressClick = false;
		return true;
	}

	return {
		get pxPerMin() {
			return pxPerMin;
		},
		get active() {
			return gestureActive();
		},
		cancelActiveGesture,
		consumeSuppressedClick,
		get pointerPreview() {
			return pointerPreview;
		},
		get miniDropDate() {
			return miniDropDate;
		},
		attach,
		cancelInteraction,
		createAtPointer,
		handleZoomWheel,
		handlePointerDown,
		handlePointerMove,
		handlePointerUp,
		handlePointerCancel
	};
}
