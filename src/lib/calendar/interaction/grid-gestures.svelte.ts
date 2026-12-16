import type { CalendarItem, DeleteScope, PlainDate } from '../types.js';
import { isRecurring } from '../recurrence.js';
import { snapToStep } from '../time.js';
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
import {
	gestureValues,
	miniDateAt,
	pointerPositionAt,
	pointerTargetAt,
	sidebarMoveValues
} from './gesture-values.js';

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
					const position = pointerPositionAt(
						host,
						pxPerMin,
						effect.gesture.start
					);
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
					? sidebarMoveValues(host, effect.gesture, miniDate)
					: null;
				miniDropDate = miniValues ? miniDate!.toString() : null;
				const values = miniValues
					? null
					: gestureValues(host, pxPerMin, effect.gesture);
				pointerPreview = values;
			} else if (effect.type === 'commit') {
				stopEdgeAutoScroll();
				suppressClick = true;
				window.setTimeout(() => (suppressClick = false), 0);
				const miniDate = miniDateAt(effect.gesture.current);
				const values =
					(miniDate && sidebarMoveValues(host, effect.gesture, miniDate)) ??
					gestureValues(host, pxPerMin, effect.gesture);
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
		const target = pointerTargetAt(host, event);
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
