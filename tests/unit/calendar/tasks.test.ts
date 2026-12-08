import { get } from 'svelte/store';
import { Temporal } from 'temporal-polyfill';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { serializeCalendarItem } from '#lib/calendar/item.js';
import { createClock } from '#lib/calendar/tasks/clock.js';
import { mergeCompletedHistory } from '#lib/calendar/tasks/history.js';
import { createTaskStore, cursorAfter } from '#lib/calendar/tasks/store.js';
import {
	calendarSections,
	classifyTask,
	daySections,
	inboxSections,
	taskCounts,
	type TaskClock
} from '#lib/calendar/tasks/derive.js';
import type { CalendarDateTime, CalendarItem } from '#lib/calendar/types.js';

const zone = 'UTC';

function zoned(value: string): Temporal.ZonedDateTime {
	return Temporal.Instant.from(value).toZonedDateTimeISO('UTC');
}

function task(
	title: string,
	options: {
		due?: CalendarDateTime | null;
		start?: CalendarDateTime | null;
		completedAt?: string | null;
		calendarId?: string;
		seriesId?: string;
	} = {}
): CalendarItem {
	const due = options.due ?? null;
	const start = options.start ?? null;
	const anchor = start ?? due;
	const dateOnly = anchor instanceof Temporal.PlainDate;
	return {
		id: `${title}-${String(due ?? start)}`,
		calendarId: options.calendarId ?? 'cal',
		kind: 'task',
		title,
		allDay: dateOnly,
		start: anchor,
		end: anchor
			? dateOnly
				? (anchor as Temporal.PlainDate).add({ days: 1 })
				: (anchor as Temporal.ZonedDateTime).add({ minutes: 30 })
			: null,
		readOnly: false,
		etag: null,
		recurrence: options.seriesId
			? {
					seriesId: options.seriesId,
					recurrenceId: String(anchor),
					isException: false
				}
			: null,
		task: {
			status: options.completedAt === undefined ? 'NEEDS-ACTION' : 'COMPLETED',
			completedAt: options.completedAt
				? Temporal.Instant.from(options.completedAt)
				: null,
			timing: anchor ? (dateOnly ? 'date' : 'due-only') : 'undated',
			start,
			due
		}
	};
}

const at = (instant: string, displayZone = zone): TaskClock => ({
	now: Temporal.Instant.from(instant),
	zone: displayZone
});
const titles = (items: CalendarItem[]) => items.map((item) => item.title);

describe('task classification', () => {
	const clock = at('2026-12-07T10:00:00Z');

	it('buckets timed, start-only, date-only, undated, and completed tasks', () => {
		expect(
			classifyTask(task('due 16', { due: zoned('2026-12-07T16:00Z') }), clock)
		).toBe('today');
		expect(
			classifyTask(
				task('start 11', { start: zoned('2026-12-07T11:00Z') }),
				clock
			)
		).toBe('today');
		expect(
			classifyTask(
				task('starts today', {
					start: zoned('2026-12-07T11:00Z'),
					due: zoned('2026-12-09T11:00Z')
				}),
				clock
			)
		).toBe('later');
		expect(
			classifyTask(task('tomorrow', { due: zoned('2026-12-08T10:00Z') }), clock)
		).toBe('tomorrow');
		expect(classifyTask(task('undated'), clock)).toBe('undated');
		expect(
			classifyTask(
				task('done', { due: zoned('2026-12-07T16:00Z'), completedAt: null }),
				clock
			)
		).toBe('completed');
		expect(
			classifyTask(
				task('three days ago', { due: Temporal.PlainDate.from('2026-12-04') }),
				clock
			)
		).toBe('overdue');
	});

	it('makes timed tasks overdue at their due time and date-only tasks at midnight', () => {
		const dueAtTwo = task('two', { due: zoned('2026-12-07T14:00Z') });
		expect(classifyTask(dueAtTwo, at('2026-12-07T13:59:59Z'))).toBe('today');
		expect(classifyTask(dueAtTwo, at('2026-12-07T14:00:00Z'))).toBe('overdue');
		const dateOnly = task('date', {
			due: Temporal.PlainDate.from('2026-12-07')
		});
		expect(classifyTask(dateOnly, at('2026-12-07T23:59:59Z'))).toBe('today');
		expect(classifyTask(dateOnly, at('2026-12-08T00:00:00Z'))).toBe('overdue');
	});

	it('uses display-zone dates across DST and in non-browser zones', () => {
		const ny = 'America/New_York';
		const dateOnly = task('date', {
			due: Temporal.PlainDate.from('2026-03-07')
		});
		expect(classifyTask(dateOnly, at('2026-03-08T04:59:00Z', ny))).toBe(
			'today'
		);
		expect(classifyTask(dateOnly, at('2026-03-08T05:00:00Z', ny))).toBe(
			'overdue'
		);
		const lateOnDstDay = task('late', { due: zoned('2026-03-09T03:59:00Z') });
		const midnightAfter = task('midnight', {
			due: zoned('2026-03-09T04:00:00Z')
		});
		const dstNoon = at('2026-03-08T16:00:00Z', ny);
		expect(classifyTask(lateOnDstDay, dstNoon)).toBe('today');
		expect(classifyTask(midnightAfter, dstNoon)).toBe('tomorrow');

		const early = task('early', { due: zoned('2026-12-08T05:00:00Z') });
		expect(classifyTask(early, at('2026-12-07T12:00:00Z'))).toBe('tomorrow');
		expect(
			classifyTask(early, at('2026-12-07T12:00:00Z', 'Pacific/Kiritimati'))
		).toBe('today');
	});
});

describe('task view sections', () => {
	const clock = at('2026-12-07T10:00:00Z');

	it('orders Today date-only first, then by time and title, with Overdue oldest first', () => {
		const sections = daySections(
			[
				task('16:00', { due: zoned('2026-12-07T16:00Z') }),
				task('b 09:30', { due: zoned('2026-12-07T09:30Z') }),
				task('a 10:30', { due: zoned('2026-12-07T10:30Z') }),
				task('z 10:30', { due: zoned('2026-12-07T10:30Z') }),
				task('date', { due: Temporal.PlainDate.from('2026-12-07') }),
				task('old', { due: Temporal.PlainDate.from('2026-12-01') }),
				task('done today', {
					due: zoned('2026-12-07T08:00Z'),
					completedAt: '2026-12-07T08:30:00Z'
				}),
				task('undated')
			],
			clock,
			'today'
		);
		expect(sections.date.toString()).toBe('2026-12-07');
		expect(titles(sections.open)).toEqual([
			'date',
			'a 10:30',
			'z 10:30',
			'16:00'
		]);
		expect(titles(sections.overdue)).toEqual(['old', 'b 09:30']);
		expect(titles(sections.completed)).toEqual(['done today']);
	});

	it('shows one recurring occurrence per day and one missed occurrence per series', () => {
		const daily = [3, 4, 5, 6, 7, 8].map((day) =>
			task(`daily ${day}`, {
				due: Temporal.PlainDate.from({ year: 2026, month: 12, day }),
				seriesId: 'daily'
			})
		);
		const today = daySections(daily, clock, 'today');
		expect(titles(today.overdue)).toEqual(['daily 6']);
		expect(titles(today.open)).toEqual(['daily 7']);
		const tomorrow = daySections(daily, clock, 'tomorrow');
		expect(tomorrow.overdue).toEqual([]);
		expect(titles(tomorrow.open)).toEqual(['daily 8']);
		expect(taskCounts(daily, clock)).toEqual({
			inbox: 0,
			today: 2,
			tomorrow: 1,
			overdue: 1
		});
	});

	it('lists Inbox as open undated tasks only', () => {
		const sections = inboxSections([
			task('b'),
			task('a'),
			task('done', { completedAt: '2026-12-06T00:00:00Z' }),
			task('dated', { due: zoned('2026-12-07T16:00Z') })
		]);
		expect(titles(sections.open)).toEqual(['a', 'b']);
	});

	it('groups calendar lists by date with one entry per recurring series', () => {
		const sections = calendarSections(
			[
				task('undated'),
				task('monday', { due: Temporal.PlainDate.from('2026-12-14') }),
				task('today', { due: zoned('2026-12-07T16:00Z') }),
				task('late', { due: Temporal.PlainDate.from('2026-12-05') }),
				...[7, 14, 21].map((day) =>
					task(`weekly ${day}`, {
						due: Temporal.PlainDate.from({ year: 2026, month: 12, day }),
						seriesId: 'weekly'
					})
				),
				...[4, 5, 8].map((day) =>
					task(`missed ${day}`, {
						due: Temporal.PlainDate.from({ year: 2026, month: 12, day }),
						seriesId: 'missed'
					})
				),
				task('other calendar', { calendarId: 'other' }),
				task('recent', { completedAt: '2026-12-01T00:00:00Z' }),
				task('newest', { completedAt: '2026-12-06T00:00:00Z' }),
				task('ancient', { completedAt: '2026-10-01T00:00:00Z' })
			],
			'cal',
			clock
		);
		expect(titles(sections.undated)).toEqual(['undated']);
		expect(
			sections.groups.map((group) => [
				group.date.toString(),
				titles(group.items)
			])
		).toEqual([
			['2026-12-05', ['late', 'missed 5']],
			['2026-12-07', ['weekly 7', 'today']],
			['2026-12-14', ['monday']]
		]);
		expect(titles(sections.completed)).toEqual(['newest', 'recent']);
	});

	it('counts Today with overdue tasks included', () => {
		const tasks = [
			task('o1', { due: zoned('2026-12-06T09:00Z') }),
			task('o2', { due: zoned('2026-12-07T09:00Z') }),
			task('t1', { due: zoned('2026-12-07T11:00Z') }),
			task('t2', { due: zoned('2026-12-07T12:00Z') }),
			task('t3', { due: Temporal.PlainDate.from('2026-12-07') }),
			task('inbox')
		];
		expect(taskCounts(tasks, clock)).toEqual({
			inbox: 1,
			today: 5,
			tomorrow: 0,
			overdue: 2
		});
	});
});

describe('task clock', () => {
	afterEach(() => vi.useRealTimers());

	it('moves a task into Overdue at its due time and rolls Today over at midnight', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-07T13:59:30Z'));
		const clock = createClock({
			now: () => Temporal.Instant.fromEpochMilliseconds(Date.now()),
			document: undefined
		});
		let now = Temporal.Instant.fromEpochMilliseconds(0);
		const stop = clock.subscribe((value) => (now = value));
		const dueAtTwo = task('two', { due: zoned('2026-12-07T14:00Z') });
		const tomorrow = task('tomorrow', {
			due: Temporal.PlainDate.from('2026-12-08')
		});
		expect(classifyTask(dueAtTwo, { now, zone })).toBe('today');
		vi.advanceTimersByTime(30_000);
		expect(now.toString()).toBe('2026-12-07T14:00:00Z');
		expect(classifyTask(dueAtTwo, { now, zone })).toBe('overdue');
		expect(classifyTask(tomorrow, { now, zone })).toBe('tomorrow');
		vi.advanceTimersByTime(10 * 60 * 60 * 1000);
		expect(now.toString()).toBe('2026-12-08T00:00:00Z');
		expect(classifyTask(tomorrow, { now, zone })).toBe('today');
		stop();
	});

	it('refreshes when the page becomes visible', () => {
		let current = Temporal.Instant.from('2026-12-07T10:00:00Z');
		const listeners = new Set<() => void>();
		const doc = {
			visibilityState: 'visible' as DocumentVisibilityState,
			addEventListener: (_: string, listener: () => void) =>
				listeners.add(listener),
			removeEventListener: (_: string, listener: () => void) =>
				listeners.delete(listener)
		} as unknown as Document;
		const clock = createClock({ now: () => current, document: doc });
		const stop = clock.subscribe(() => {});
		current = Temporal.Instant.from('2026-12-08T07:00:00Z');
		listeners.forEach((listener) => listener());
		expect(get(clock).toString()).toBe('2026-12-08T07:00:00Z');
		stop();
		expect(listeners.size).toBe(0);
	});
});

const wire = (items: CalendarItem[]) =>
	new Response(`[${items.map(serializeCalendarItem).join(',')}]`);

describe('task store', () => {
	it('loads the snapshot and surfaces provider errors', async () => {
		const open = task('open');
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(wire([open]))
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ error: 'Provider unavailable' }), {
					status: 502
				})
			);
		const store = createTaskStore(fetcher);
		await store.load();
		expect(fetcher).toHaveBeenCalledWith('/api/tasks');
		expect(get(store.state)).toMatchObject({ loaded: true, error: null });
		expect(titles(get(store.state).tasks)).toEqual(['open']);
		await expect(store.load()).rejects.toThrow('Provider unavailable');
		expect(get(store.state)).toMatchObject({
			loaded: true,
			error: 'Provider unavailable'
		});
		expect(titles(get(store.state).tasks)).toEqual(['open']);
	});

	it('ignores stale snapshots and reloads after a write lands mid-flight', async () => {
		const responses: Array<(response: Response) => void> = [];
		const fetcher = vi.fn<typeof fetch>(
			() => new Promise((resolve) => responses.push(resolve))
		);
		const store = createTaskStore(fetcher);
		const first = store.load();
		const second = store.load();
		responses[1](wire([task('second')]));
		await second;
		responses[0](wire([task('first')]));
		await first;
		expect(titles(get(store.state).tasks)).toEqual(['second']);

		const third = store.load();
		store.upsertLocal(task('local'));
		responses[2](wire([task('before write')]));
		await vi.waitFor(() => expect(responses).toHaveLength(4));
		responses[3](wire([task('after write'), task('local')]));
		await third;
		expect(titles(get(store.state).tasks)).toEqual(['after write', 'local']);
	});

	it('upserts in place, drops items that are no longer tasks, and prunes calendars', () => {
		const store = createTaskStore(vi.fn<typeof fetch>());
		const first = task('first');
		store.upsertLocal(first);
		store.upsertLocal(task('second', { calendarId: 'other' }));
		store.upsertLocal({ ...first, title: 'renamed' });
		expect(titles(get(store.state).tasks)).toEqual(['renamed', 'second']);
		store.upsertLocal({ ...first, kind: 'event', task: null });
		expect(titles(get(store.state).tasks)).toEqual(['second']);
		store.pruneCalendars(new Set(['other']));
		expect(get(store.state).tasks).toEqual([]);
		store.upsertLocal(first);
		store.removeLocal(first.id);
		expect(store.find(first.id)).toBeUndefined();
	});

	it('rejects completed history that finishes after calendar pruning', async () => {
		let resolve!: (response: Response) => void;
		const store = createTaskStore(
			vi.fn<typeof fetch>(() => new Promise((done) => (resolve = done)))
		);
		const pending = store.loadCompleted('calendar', {
			before: Temporal.Now.instant(),
			beforeId: null
		});
		store.pruneCalendars(new Set(['calendar']));
		resolve(wire([task('old')]));
		await expect(pending).rejects.toThrow('Task history changed');
	});

	it('requests completed history pages with the cursor and reports failures', async () => {
		const done = task('done', { completedAt: '2026-12-01T09:00:00Z' });
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(wire([done]))
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ error: 'Task list not found' }), {
					status: 404
				})
			);
		const store = createTaskStore(fetcher);
		const cursor = cursorAfter(done);
		expect(titles(await store.loadCompleted('cal/one', cursor, 20))).toEqual([
			'done'
		]);
		const url = new URL(String(fetcher.mock.calls[0][0]), 'http://local');
		expect(url.pathname).toBe('/api/tasks/completed');
		expect(Object.fromEntries(url.searchParams)).toEqual({
			calendarId: 'cal/one',
			before: '2026-12-01T09:00:00Z',
			beforeId: done.id,
			limit: '20'
		});
		await expect(
			store.loadCompleted('cal', { before: cursor.before, beforeId: null })
		).rejects.toThrow('Task list not found');
		const second = new URL(String(fetcher.mock.calls[1][0]), 'http://local');
		expect(second.searchParams.has('beforeId')).toBe(false);
	});
});

describe('completed history merge', () => {
	it('prefers tracked copies, removes duplicates, and keeps completion order', () => {
		const recent = task('recent', { completedAt: '2026-12-05T09:00:00Z' });
		const older = task('older', { completedAt: '2026-10-01T09:00:00Z' });
		const reopened = task('reopened', { completedAt: '2026-09-01T09:00:00Z' });
		const oldest = task('oldest', { completedAt: '2026-08-01T09:00:00Z' });
		expect(
			titles(
				mergeCompletedHistory(
					[recent],
					[oldest, older, recent, reopened],
					[
						recent,
						{ ...reopened, task: { ...reopened.task!, status: 'NEEDS-ACTION' } }
					]
				)
			)
		).toEqual(['recent', 'older', 'oldest']);
	});
});
