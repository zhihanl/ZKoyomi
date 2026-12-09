import { Temporal } from 'temporal-polyfill';
import { minutesFromLocalMidnight } from '../time.js';
import { allDaySpan } from './partition.js';
import type { CalendarItem, PlainDate, ZonedDateTime } from '../types.js';

export interface TimedSegment {
	itemId: CalendarItem['id'];
	day: PlainDate;
	dayIndex: number;
	startMinute: number;
	endMinute: number;
}

export interface TimedLayoutItem extends TimedSegment {
	lane: number;
	laneCount: number;
	top: number;
	height: number;
	leftFraction: number;
	widthFraction: number;
}

export interface GridRect {
	left: number;
	top: number;
	width: number;
	height: number;
}

export interface GridHit {
	dayIndex: number;
	minute: number;
}

export interface TimedLaneSegment extends TimedSegment {
	lane: number;
	laneCount: number;
}

export interface ExpandedTimedSegment extends TimedLaneSegment {
	leftFraction: number;
	widthFraction: number;
}

function isZonedDateTime(value: CalendarItem['start']): value is ZonedDateTime {
	return value instanceof Temporal.ZonedDateTime;
}

function dayStart(day: PlainDate, timeZone: string): ZonedDateTime {
	return Temporal.ZonedDateTime.from({
		timeZone,
		year: day.year,
		month: day.month,
		day: day.day,
		hour: 0,
		minute: 0
	});
}

export function splitTimedItems(
	items: readonly CalendarItem[],
	visibleDays: readonly PlainDate[],
	displayTimeZone: string
): TimedSegment[] {
	if (!displayTimeZone)
		throw new RangeError('Display time zone must not be empty');
	const timedItems = items.filter(
		(item) =>
			!item.allDay &&
			isZonedDateTime(item.start) &&
			isZonedDateTime(item.end) &&
			allDaySpan(item, displayTimeZone) === null
	);
	const segments: TimedSegment[] = [];

	for (const [dayIndex, day] of visibleDays.entries()) {
		const startOfDay = dayStart(day, displayTimeZone);
		const endOfDay = startOfDay.add({ days: 1 });
		const dayStartNs = startOfDay.epochNanoseconds;
		const dayEndNs = endOfDay.epochNanoseconds;

		for (const item of timedItems) {
			if (!isZonedDateTime(item.start) || !isZonedDateTime(item.end)) {
				continue;
			}
			const start = item.start.withTimeZone(displayTimeZone);
			const end = item.end.withTimeZone(displayTimeZone);
			const startNs = start.epochNanoseconds;
			const endNs = end.epochNanoseconds;
			const clippedStartNs = startNs > dayStartNs ? startNs : dayStartNs;
			const clippedEndNs = endNs < dayEndNs ? endNs : dayEndNs;
			if (clippedStartNs >= clippedEndNs) continue;

			const clippedStart =
				Temporal.Instant.fromEpochNanoseconds(
					clippedStartNs
				).toZonedDateTimeISO(displayTimeZone);
			const clippedEndMinute =
				clippedEndNs === dayEndNs
					? 1440
					: minutesFromLocalMidnight(
							Temporal.Instant.fromEpochNanoseconds(
								clippedEndNs
							).toZonedDateTimeISO(displayTimeZone)
						);
			segments.push({
				itemId: item.id,
				day,
				dayIndex,
				startMinute: minutesFromLocalMidnight(clippedStart),
				endMinute: clippedEndMinute
			});
		}
	}

	return segments;
}

function compareSegments(a: TimedSegment, b: TimedSegment): number {
	return a.startMinute - b.startMinute || b.endMinute - a.endMinute;
}

function assignClusterLanes(cluster: TimedSegment[]): TimedLaneSegment[] {
	const laneEnds: number[] = [];
	const assigned: TimedLaneSegment[] = [];

	for (const segment of cluster) {
		let lane = laneEnds.findIndex(
			(endMinute) => endMinute <= segment.startMinute
		);
		if (lane === -1) lane = laneEnds.length;
		laneEnds[lane] = segment.endMinute;
		assigned.push({ ...segment, lane, laneCount: 0 });
	}

	const laneCount = laneEnds.length;
	return assigned.map((segment) => ({ ...segment, laneCount }));
}

export function assignTimedLanes(
	segments: readonly TimedSegment[]
): TimedLaneSegment[] {
	const byDay = new Map<number, TimedSegment[]>();
	for (const segment of segments) {
		const daySegments = byDay.get(segment.dayIndex) ?? [];
		daySegments.push(segment);
		byDay.set(segment.dayIndex, daySegments);
	}

	const result: TimedLaneSegment[] = [];
	for (const daySegments of byDay.values()) {
		const sorted = [...daySegments].sort(compareSegments);
		let cluster: TimedSegment[] = [];
		let clusterEnd = Number.NEGATIVE_INFINITY;

		const finishCluster = () => {
			if (cluster.length > 0) result.push(...assignClusterLanes(cluster));
			cluster = [];
			clusterEnd = Number.NEGATIVE_INFINITY;
		};

		for (const segment of sorted) {
			if (cluster.length > 0 && segment.startMinute >= clusterEnd) {
				finishCluster();
			}
			cluster.push(segment);
			clusterEnd = Math.max(clusterEnd, segment.endMinute);
		}
		finishCluster();
	}
	return result;
}

export function expandTimedLanes(
	segments: readonly TimedLaneSegment[]
): ExpandedTimedSegment[] {
	const byDay = new Map<number, TimedLaneSegment[]>();
	for (const segment of segments) {
		const daySegments = byDay.get(segment.dayIndex) ?? [];
		daySegments.push(segment);
		byDay.set(segment.dayIndex, daySegments);
	}

	return segments.map((segment) => {
		const daySegments = byDay.get(segment.dayIndex) ?? [];
		let span = 1;
		for (
			let candidateLane = segment.lane + 1;
			candidateLane < segment.laneCount;
			candidateLane += 1
		) {
			const isBlocked = daySegments.some(
				(other) =>
					other.lane === candidateLane &&
					other.startMinute < segment.endMinute &&
					other.endMinute > segment.startMinute
			);
			if (isBlocked) break;
			span += 1;
		}
		return {
			...segment,
			leftFraction: segment.lane / segment.laneCount,
			widthFraction: span / segment.laneCount
		};
	});
}

export interface TimedGeometry {
	top: number;
	height: number;
	leftFraction: number;
	widthFraction: number;
}

export function timedGeometry(
	startMinute: number,
	endMinute: number,
	lane: number,
	laneCount: number,
	pxPerMin: number,
	laneSpan = 1
): TimedGeometry {
	if (
		!Number.isFinite(startMinute) ||
		!Number.isFinite(endMinute) ||
		endMinute < startMinute
	) {
		throw new RangeError('Timed segment minutes must be finite and ordered');
	}
	if (
		!Number.isInteger(laneCount) ||
		laneCount < 1 ||
		!Number.isInteger(lane) ||
		lane < 0 ||
		lane >= laneCount
	) {
		throw new RangeError('Lane must be an integer within the lane count');
	}
	if (
		!Number.isInteger(laneSpan) ||
		laneSpan < 1 ||
		lane + laneSpan > laneCount
	) {
		throw new RangeError('Lane span must fit within the lane count');
	}
	if (!Number.isFinite(pxPerMin) || pxPerMin <= 0) {
		throw new RangeError('pxPerMin must be a positive finite number');
	}
	return {
		top: startMinute * pxPerMin,
		height: (endMinute - startMinute) * pxPerMin,
		leftFraction: lane / laneCount,
		widthFraction: laneSpan / laneCount
	};
}

export function hitTestGrid(
	pointerX: number,
	pointerY: number,
	rect: GridRect,
	dayCount: number,
	pxPerMin: number
): GridHit | null {
	if (
		!Number.isFinite(pointerX) ||
		!Number.isFinite(pointerY) ||
		!Number.isFinite(rect.left) ||
		!Number.isFinite(rect.top) ||
		!Number.isFinite(rect.width) ||
		!Number.isFinite(rect.height) ||
		rect.width <= 0 ||
		rect.height <= 0 ||
		!Number.isInteger(dayCount) ||
		dayCount <= 0 ||
		!Number.isFinite(pxPerMin) ||
		pxPerMin <= 0
	) {
		return null;
	}

	const x = pointerX - rect.left;
	const y = pointerY - rect.top;
	const gridHeight = 1440 * pxPerMin;
	if (
		x < 0 ||
		x >= rect.width ||
		y < 0 ||
		y >= Math.min(rect.height, gridHeight)
	) {
		return null;
	}
	return {
		dayIndex: Math.floor((x / rect.width) * dayCount),
		minute: y / pxPerMin
	};
}

export function layoutTimedItems(
	items: readonly CalendarItem[],
	visibleDays: readonly PlainDate[],
	displayTimeZone: string,
	pxPerMin: number
): TimedLayoutItem[] {
	if (!Number.isFinite(pxPerMin) || pxPerMin <= 0) {
		throw new RangeError('pxPerMin must be a positive finite number');
	}
	const expanded = expandTimedLanes(
		assignTimedLanes(splitTimedItems(items, visibleDays, displayTimeZone))
	);
	return expanded.map((segment) => {
		const geometry = timedGeometry(
			segment.startMinute,
			segment.endMinute,
			segment.lane,
			segment.laneCount,
			pxPerMin,
			segment.widthFraction * segment.laneCount
		);
		return { ...segment, ...geometry };
	});
}
