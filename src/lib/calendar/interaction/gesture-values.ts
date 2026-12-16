import { Temporal } from 'temporal-polyfill';
import type { CalendarItem, PlainDate, ZonedDateTime } from '../types.js';
import { snapToStep, toDisplayZone } from '../time.js';
import type { PointerState, PointerTarget } from './pointer.js';
import type { PointerPreview } from './grid-gestures.svelte.js';

/** The slice of the gesture host that geometry needs; see `GestureHost`. */
export interface GestureGeometryHost {
	readonly scrollElement: HTMLDivElement;
	readonly calendarPanel: HTMLElement;
	readonly snapMinutes: number;
	readonly displayZone: string;
	readonly visibleStart: PlainDate;
	readonly items: readonly CalendarItem[];
	itemById(itemId: string): CalendarItem;
	inAllDayRow(item: Pick<CalendarItem, 'allDay' | 'start' | 'end'>): boolean;
	writableCalendarId(): string;
}

export function pointerPositionAt(
	host: GestureGeometryHost,
	pxPerMin: number,
	point: { x: number; y: number }
) {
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
	if (point.y < scrollBounds.top || point.y >= scrollBounds.bottom) return null;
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

export function miniDateAt(point: { x: number; y: number }): PlainDate | null {
	const element = document
		.elementFromPoint(point.x, point.y)
		?.closest<HTMLElement>('[data-mini-date]');
	return element?.dataset.miniDate
		? Temporal.PlainDate.from(element.dataset.miniDate)
		: null;
}

export function sidebarMoveValues(
	host: GestureGeometryHost,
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

export function pointerTargetAt(
	host: GestureGeometryHost,
	event: PointerEvent
): PointerTarget | null {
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

export function instantOnGrid(
	host: GestureGeometryHost,
	dayIndex: number,
	minute: number
): ZonedDateTime {
	const date = host.visibleStart.add({ days: dayIndex });
	return date
		.toPlainDateTime('00:00')
		.add({ minutes: minute })
		.toZonedDateTime(host.displayZone);
}

export function gestureValues(
	host: GestureGeometryHost,
	pxPerMin: number,
	gesture: Extract<PointerState, { phase: 'active' }>
): PointerPreview | null {
	const from = pointerPositionAt(host, pxPerMin, gesture.start);
	const to = pointerPositionAt(host, pxPerMin, gesture.current);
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
			const start = instantOnGrid(host, to.dayIndex, to.minute);
			return {
				itemId: null,
				allDay: false,
				start: start.toString(),
				end: start.add({ minutes: Math.max(30, host.snapMinutes) }).toString(),
				dayIndex: to.dayIndex,
				title: '',
				calendarId: host.writableCalendarId()
			};
		}
		const startMinute = Math.min(from.minute, to.minute);
		const endMinute = Math.max(from.minute, to.minute);
		const start = instantOnGrid(host, to.dayIndex, startMinute);
		const end = instantOnGrid(
			host,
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
		const end = toDisplayZone(original.end as ZonedDateTime, host.displayZone);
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
		const target = instantOnGrid(host, to.dayIndex, to.minute);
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
		const start = instantOnGrid(host, to.dayIndex, to.minute);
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
