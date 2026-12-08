import { get } from 'svelte/store';
import { Temporal } from 'temporal-polyfill';
import { describe, expect, it, vi } from 'vitest';
import {
	applyItemPatch,
	createItemStore,
	getPrefetchRange,
	mergeItemsById,
	requestItemPatch,
	RecurrenceChangeError
} from '#lib/calendar/client-store.js';
import type { CalendarItem } from '#lib/calendar/types.js';

function item(id: string, title = id): CalendarItem {
	return {
		id,
		calendarId: 'calendar-1',
		kind: 'event',
		title,
		allDay: false,
		start: Temporal.ZonedDateTime.from('2026-12-07T09:00+00:00[UTC]'),
		end: Temporal.ZonedDateTime.from('2026-12-07T10:00+00:00[UTC]'),
		readOnly: false,
		etag: null,
		recurrence: null,
		task: null
	};
}

describe('client item store helpers', () => {
	it('ignores a pre-mutation load that finishes after a replacement snapshot', async () => {
		let finish!: (response: Response) => void;
		const fetcher = vi
			.fn<typeof fetch>()
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						finish = resolve;
					})
			)
			.mockResolvedValueOnce(Response.json([item('retained')]));
		const store = createItemStore(fetcher);
		const pending = store.load({ from: 'from', to: 'to' });
		await store.load({ from: 'from', to: 'to' }, true);
		finish(Response.json([item('deleted')]));
		await pending;
		expect(get(store.state).items.map((entry) => entry.id)).toEqual([
			'retained'
		]);
	});
	it('replaces occurrence snapshots after a series mutation instead of retaining stale IDs', async () => {
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(Response.json([item('old'), item('retained')]))
			.mockResolvedValueOnce(Response.json([item('retained')]));
		const store = createItemStore(fetcher);
		await store.load({ from: 'from', to: 'to' });
		await store.load({ from: 'from', to: 'to' }, true);
		expect(get(store.state).items.map((entry) => entry.id)).toEqual([
			'retained'
		]);
	});

	it('exposes affected recurrence data for explicit confirmation without treating it as a conflict', async () => {
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValue(
				Response.json(
					{ error: 'Confirm removal', affectedOccurrences: ['2026-12-08'] },
					{ status: 409 }
				)
			);
		await expect(
			requestItemPatch(
				fetcher,
				'item',
				{ scope: 'series', etag: '"v1"', recurrenceRule: null },
				'"v1"'
			)
		).rejects.toBeInstanceOf(RecurrenceChangeError);
	});
	it('prunes changed calendars and ignores late loads without losing unrelated items', async () => {
		let resolve!: (response: Response) => void;
		const other = { ...item('other'), calendarId: 'calendar-2' };
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(new Response(JSON.stringify([item('one'), other])))
			.mockImplementationOnce(
				() =>
					new Promise((done) => {
						resolve = done;
					})
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ error: 'Provider unavailable' }), {
					status: 502
				})
			);
		const store = createItemStore(fetcher);
		await store.load({ from: 'from', to: 'to' });
		const pending = store.load({ from: 'from', to: 'to' });
		store.pruneCalendars(new Set(['calendar-1']));
		resolve(new Response(JSON.stringify([item('one')])));
		await pending;
		await expect(store.load({ from: 'from', to: 'to' })).rejects.toThrow(
			'Provider unavailable'
		);
		expect(get(store.state).items).toEqual([other]);
	});
	it('keeps undated tasks out of the grid store and clears dates optimistically', async () => {
		const scheduledTask: CalendarItem = {
			...item('dated'),
			kind: 'task',
			task: {
				status: 'NEEDS-ACTION',
				completedAt: null,
				timing: 'start-due',
				start: item('dated').start,
				due: item('dated').end
			}
		};
		const undated: CalendarItem = {
			...scheduledTask,
			id: 'undated',
			start: null,
			end: null,
			task: {
				...scheduledTask.task!,
				timing: 'undated',
				start: null,
				due: null
			}
		};
		const store = createItemStore(
			vi
				.fn<typeof fetch>()
				.mockResolvedValue(
					new Response(JSON.stringify([scheduledTask, undated]))
				)
		);
		await store.load({ from: 'from', to: 'to' });
		expect(get(store.state).items.map((entry) => entry.id)).toEqual(['dated']);

		const cleared = applyItemPatch(scheduledTask, {
			scope: 'series',
			etag: null,
			start: null,
			end: null
		});
		expect(cleared.start).toBeNull();
		expect(cleared.task?.timing).toBe('undated');
		store.upsertLocal(cleared);
		expect(get(store.state).items).toEqual([]);

		const dated = applyItemPatch(undated, {
			scope: 'series',
			etag: null,
			allDay: true,
			start: '2026-12-08',
			end: '2026-12-09'
		});
		expect(dated.task?.timing).toBe('date');
		expect(dated.task?.due?.toString()).toBe('2026-12-08');
	});

	it('fetches one visible range plus one range before and after', () => {
		const start = Temporal.ZonedDateTime.from('2026-12-07T00:00+00:00[UTC]');
		const end = start.add({ days: 7 });

		expect(getPrefetchRange(start, end, 7)).toEqual({
			from: '2026-11-30T00:00:00+00:00[UTC]',
			to: '2026-12-21T00:00:00+00:00[UTC]'
		});
		expect(() => getPrefetchRange(start, end, 0)).toThrow(/positive number/);
	});

	it('merges fetched values by id while preserving unrelated cached items', () => {
		const current = [item('one'), item('two')];
		const incoming = [item('one', 'Updated'), item('three')];

		expect(mergeItemsById(current, incoming)).toEqual([
			item('one', 'Updated'),
			item('two'),
			item('three')
		]);
	});

	it('loads and parses serialized Temporal values', async () => {
		const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(JSON.stringify([JSON.parse(JSON.stringify(item('one')))]), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			})
		);
		const store = createItemStore(fetcher);

		await store.load({ from: 'from', to: 'to' });

		expect(fetcher).toHaveBeenCalledWith('/api/items?from=from&to=to');
		expect(get(store.state).items[0].start).toBeInstanceOf(
			Temporal.ZonedDateTime
		);
		expect(get(store.state).loading).toBe(false);
	});

	it('creates and stores a parsed item', async () => {
		const created = item('created');
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValue(
				new Response(JSON.stringify(created), { status: 201 })
			);
		const store = createItemStore(fetcher);
		const draft = {
			calendarId: 'calendar-1',
			title: 'created',
			allDay: false,
			start: '2026-12-07T09:00:00Z[UTC]',
			end: '2026-12-07T10:00:00Z[UTC]',
			location: 'Boardroom',
			description: 'Agenda',
			kind: 'event' as const
		};

		await expect(store.create(draft)).resolves.toMatchObject({
			id: 'created',
			title: 'created'
		});

		expect(fetcher).toHaveBeenCalledWith('/api/items', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(draft)
		});
		expect(get(store.state).items).toEqual([created]);
	});

	it('surfaces item creation API errors without changing cached items', async () => {
		const store = createItemStore(
			vi.fn<typeof fetch>().mockResolvedValue(
				new Response(JSON.stringify({ error: 'Calendar is read-only' }), {
					status: 403
				})
			)
		);

		await expect(
			store.create({
				calendarId: 'calendar-1',
				title: 'new item',
				allDay: false,
				start: '2026-12-07T09:00:00Z[UTC]',
				end: '2026-12-07T10:00:00Z[UTC]',
				kind: 'event'
			})
		).rejects.toThrow('Calendar is read-only');
		expect(get(store.state).items).toEqual([]);
	});

	it('exposes API failures and leaves cached items intact', async () => {
		const store = createItemStore(
			vi.fn<typeof fetch>().mockResolvedValue(
				new Response(JSON.stringify({ error: 'Provider unavailable' }), {
					status: 503,
					headers: { 'Content-Type': 'application/json' }
				})
			)
		);

		await expect(store.load({ from: 'from', to: 'to' })).rejects.toThrow(
			'Provider unavailable'
		);
		expect(get(store.state).error).toBe('Provider unavailable');
		expect(get(store.state).loading).toBe(false);
	});

	it('optimistically updates an item and replaces it with the server response', async () => {
		const saved = item('one', 'Saved title');
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(new Response(JSON.stringify([item('one')])))
			.mockResolvedValueOnce(new Response(JSON.stringify(saved)));
		const store = createItemStore(fetcher);
		await store.load({ from: 'from', to: 'to' });

		await store.update('one', {
			scope: 'series',
			etag: '"old"',
			title: 'Saved title'
		});

		expect(get(store.state).items[0].title).toBe('Saved title');
		expect(fetcher.mock.calls[1][1]).toMatchObject({
			method: 'PATCH',
			body: JSON.stringify({
				scope: 'series',
				etag: null,
				title: 'Saved title'
			})
		});
	});

	it('preserves omitted details and applies explicit detail clears optimistically', async () => {
		const original: CalendarItem = {
			...item('one'),
			location: 'Boardroom',
			description: 'Agenda'
		};
		const saved: CalendarItem = {
			...original,
			description: null,
			availability: 'free',
			visibility: 'private'
		};
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(new Response(JSON.stringify([original])))
			.mockResolvedValueOnce(new Response(JSON.stringify(saved)));
		const store = createItemStore(fetcher);
		await store.load({ from: 'from', to: 'to' });

		await store.update('one', {
			scope: 'series',
			etag: '"v1"',
			description: null,
			availability: 'free',
			visibility: 'private'
		});

		expect(get(store.state).items[0]).toMatchObject({
			location: 'Boardroom',
			description: null,
			availability: 'free',
			visibility: 'private'
		});
		expect(fetcher.mock.calls[1][1]).toMatchObject({
			body: JSON.stringify({
				scope: 'series',
				etag: null,
				description: null,
				availability: 'free',
				visibility: 'private'
			})
		});
	});

	it('rolls back optimistic changes and shows a notice when a write fails', async () => {
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(new Response(JSON.stringify([item('one')])))
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ error: 'Provider unavailable' }), {
					status: 503
				})
			);
		const store = createItemStore(fetcher);
		await store.load({ from: 'from', to: 'to' });

		await expect(
			store.update('one', { scope: 'series', etag: '"v1"', title: 'Changed' })
		).rejects.toThrow('Provider unavailable');

		expect(get(store.state).items[0].title).toBe('one');
		expect(get(store.state).notice).toBe('Provider unavailable');
	});

	it('refreshes cached items after a conflict and preserves the conflict notice', async () => {
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(new Response(JSON.stringify([item('one')])))
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({ error: 'Item changed elsewhere', conflict: true }),
					{
						status: 409
					}
				)
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify([item('one', 'Remote title')]))
			);
		const store = createItemStore(fetcher);
		await store.load({ from: 'from', to: 'to' });

		await expect(
			store.update('one', {
				scope: 'series',
				etag: '"v1"',
				title: 'Local title'
			})
		).rejects.toThrow('Item changed elsewhere');

		expect(get(store.state).items[0].title).toBe('Remote title');
		expect(get(store.state).notice).toBe('Item changed elsewhere');
	});

	it('restores and refreshes an item after a delete conflict', async () => {
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(new Response(JSON.stringify([item('one')])))
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({ error: 'Item changed elsewhere', conflict: true }),
					{ status: 409 }
				)
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify([item('one', 'Remote title')]))
			);
		const store = createItemStore(fetcher);
		await store.load({ from: 'from', to: 'to' });

		await expect(store.remove('one')).rejects.toThrow('Item changed elsewhere');

		expect(get(store.state).items[0].title).toBe('Remote title');
		expect(get(store.state).notice).toBe('Item changed elsewhere');
	});
});
