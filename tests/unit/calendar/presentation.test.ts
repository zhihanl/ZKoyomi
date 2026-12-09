import { describe, expect, it } from 'vitest';
import {
	calendarPalette,
	emptyPresentation,
	mutatePresentation,
	parsePresentationMutation,
	presentCalendars,
	taskCalendarOrder,
	validatePresentation
} from '#lib/calendar/presentation.js';
import { resolveDefaultTaskCalendar } from '#lib/calendar/preferences.js';
import { reconcilePresentation as reconcile } from '#lib/calendar/presentation.js';
import type { Calendar } from '#lib/calendar/types.js';

const a = 'caldav:one:YQ';
const b = 'google:two:Yg';
const c = 'caldav:one:Yw';
const calendars: Calendar[] = [a, b, c].map((id, index) => ({
	id,
	sourceId: index === 1 ? 'two' : 'one',
	name: id,
	color: '#123456',
	visible: index !== 0,
	readOnly: false,
	supports: { tasks: index !== 1, events: true }
}));
function grouped() {
	let state = mutatePresentation(
		emptyPresentation(),
		{ type: 'create-group', id: 'work', name: 'Work' },
		[a, b, c]
	);
	state = mutatePresentation(state, {
		type: 'move-calendar',
		id: a,
		groupId: 'work',
		beforeId: null
	});
	return mutatePresentation(state, {
		type: 'move-calendar',
		id: b,
		groupId: 'work',
		beforeId: null
	});
}
describe('calendar presentation', () => {
	it('provides all fourteen semantic swatches for every theme', () => {
		expect(calendarPalette.map((swatch) => swatch.id)).toEqual([
			'rosewater',
			'flamingo',
			'pink',
			'purple',
			'red',
			'maroon',
			'orange',
			'yellow',
			'green',
			'teal',
			'sky',
			'sapphire',
			'blue',
			'lavender'
		]);
		for (const swatch of calendarPalette) {
			for (const theme of [
				'light',
				'dark',
				'catppuccin-latte',
				'catppuccin-frappe',
				'catppuccin-macchiato',
				'catppuccin-mocha'
			] as const)
				expect(swatch[theme]).toMatch(/^#[0-9a-f]{6}$/i);
		}
	});

	it('rejects invalid IDs, duplicate membership, empty names, tokens, and missing targets', () => {
		expect(() =>
			validatePresentation({ ...grouped(), ungrouped: [a] })
		).toThrow(/duplicated/);
		for (const mutation of [
			{ type: 'rename-calendar', id: '__proto__', name: 'Bad' },
			{ type: 'rename-group', id: 'work', name: '  ' },
			{ type: 'colour-calendar', id: a, colour: 'invalid' },
			{ type: 'colour-calendar', id: a }
		])
			expect(() => parsePresentationMutation(mutation)).toThrow();
		expect(() =>
			mutatePresentation(grouped(), {
				type: 'move-calendar',
				id: a,
				groupId: 'missing',
				beforeId: null
			})
		).toThrow(/Group/);
	});
	it('keeps a separate task order that group changes leave alone', () => {
		const state = grouped();
		// Files written before task ordering existed load with the flat order.
		const { taskOrder: _ignored, ...legacy } = state;
		void _ignored;
		expect(validatePresentation(legacy).taskOrder).toEqual([]);
		expect(taskCalendarOrder(state)).toEqual([c, a, b]);
		const moved = mutatePresentation(state, {
			type: 'move-task-calendar',
			id: b,
			beforeId: c
		});
		expect(moved.taskOrder).toEqual([b, c, a]);
		expect(taskCalendarOrder(moved)).toEqual([b, c, a]);
		expect(moved.groups).toEqual(state.groups);
		expect(moved.ungrouped).toEqual(state.ungrouped);
		// Group moves and deletion do not touch the task order.
		const regrouped = mutatePresentation(moved, {
			type: 'move-calendar',
			id: a,
			groupId: null,
			beforeId: c
		});
		expect(regrouped.taskOrder).toEqual([b, c, a]);
		const deleted = mutatePresentation(regrouped, {
			type: 'delete-group',
			id: 'work'
		});
		expect(deleted.taskOrder).toEqual([b, c, a]);
		// A calendar without a task position follows the placed ones in flat order.
		const extra = 'caldav:one:ZA';
		expect(taskCalendarOrder(reconcile(deleted, [extra]))).toEqual([
			b,
			c,
			a,
			extra
		]);
		expect(
			parsePresentationMutation({
				type: 'move-task-calendar',
				id: a,
				beforeId: null
			})
		).toEqual({ type: 'move-task-calendar', id: a, beforeId: null });
		expect(() =>
			parsePresentationMutation({
				type: 'move-task-calendar',
				id: a,
				beforeId: 'work'
			})
		).toThrow(/target/);
		expect(() =>
			mutatePresentation(state, {
				type: 'move-task-calendar',
				id: a,
				beforeId: 'caldav:one:bWlzc2luZw'
			})
		).toThrow(/no longer exists/);
	});
	it('preserves filtered and absent members through moves, renames, and deletion', () => {
		const state = grouped();
		const renamed = mutatePresentation(state, {
			type: 'rename-group',
			id: 'work',
			name: 'New'
		});
		expect(renamed.groups[0]).toEqual({ ...state.groups[0], name: 'New' });
		const moved = mutatePresentation(renamed, {
			type: 'move-calendar',
			id: c,
			groupId: 'work',
			beforeId: a
		});
		expect(moved.groups[0].calendarIds).toEqual([c, a, b]);
		const deleted = mutatePresentation(
			state,
			{ type: 'delete-group', id: 'work' },
			[c]
		);
		expect(deleted.ungrouped).toEqual([c, a, b]);
		expect(deleted.groups).toEqual([]);
		expect(state.groups).toHaveLength(1);
	});
	it('resolves shared names, theme tokens, inherited colours, and default order without visibility filtering', () => {
		let state = grouped();
		state = mutatePresentation(state, {
			type: 'rename-calendar',
			id: a,
			name: 'Personal'
		});
		state = mutatePresentation(state, {
			type: 'colour-calendar',
			id: a,
			colour: 'blue'
		});
		const light = presentCalendars(calendars, state, 'light');
		const dark = presentCalendars(calendars, state, 'dark');
		expect(light.map((entry) => entry.id)).toEqual([c, a, b]);
		expect(light[1]).toMatchObject({ name: 'Personal', visible: false });
		expect(light[1].color).not.toBe(dark[1].color);
		expect(light[0].color).toBe('#123456');
		expect(resolveDefaultTaskCalendar(light, null)?.id).toBe(c);
		expect(resolveDefaultTaskCalendar(light, a)?.id).toBe(a);
		const returned = presentCalendars(
			[...calendars, { ...calendars[0], id: 'caldav:one:ZA' }],
			state,
			'light'
		);
		expect(returned.map((entry) => entry.id)).toEqual([
			c,
			'caldav:one:ZA',
			a,
			b
		]);
	});
	it('reorders whole groups without disturbing members and supports ungrouping', () => {
		let state = mutatePresentation(grouped(), {
			type: 'create-group',
			id: 'other',
			name: 'Other'
		});
		state = mutatePresentation(state, {
			type: 'move-group',
			id: 'other',
			beforeId: 'work'
		});
		expect(state.groups.map((entry) => entry.id)).toEqual(['other', 'work']);
		expect(state.groups[1].calendarIds).toEqual([a, b]);
		state = mutatePresentation(state, {
			type: 'move-calendar',
			id: a,
			groupId: null,
			beforeId: c
		});
		expect(state.ungrouped).toEqual([a, c]);
	});
	it('clears colour overrides without changing names or membership and follows updated provider colours', () => {
		const state = grouped();
		state.overrides = {
			[a]: { name: 'Mine', colour: 'red' },
			[b]: { colour: 'blue' },
			[c]: { colour: 'purple' }
		};
		let reset = mutatePresentation(
			state,
			parsePresentationMutation({
				type: 'colour-calendar',
				id: a,
				colour: null
			})
		);
		reset = mutatePresentation(
			reset,
			parsePresentationMutation({
				type: 'colour-calendar',
				id: c,
				colour: null
			})
		);
		expect(reset.overrides).toEqual({
			[a]: { name: 'Mine' },
			[b]: { colour: 'blue' }
		});
		expect(reset.groups).toEqual(state.groups);
		expect(reset.ungrouped).toEqual(state.ungrouped);
		expect(state.overrides[a]).toEqual({ name: 'Mine', colour: 'red' });
		const updated = calendars.map((calendar) => ({
			...calendar,
			color: '#abcdef'
		}));
		for (const theme of ['light', 'dark'] as const) {
			expect(
				presentCalendars(updated, reset, theme).find((entry) => entry.id === a)
			).toMatchObject({ name: 'Mine', color: '#abcdef', visible: false });
		}
	});

	it('keeps legacy palette IDs valid and applies a new swatch per active theme', () => {
		let state = mutatePresentation(
			emptyPresentation(),
			{
				type: 'colour-calendar',
				id: a,
				colour: 'lavender'
			},
			[a]
		);
		state = mutatePresentation(
			state,
			{
				type: 'colour-calendar',
				id: b,
				colour: 'orange'
			},
			[a, b]
		);
		state = mutatePresentation(
			state,
			{
				type: 'colour-calendar',
				id: c,
				colour: 'purple'
			},
			[a, b, c]
		);
		expect(
			presentCalendars(calendars, state, 'catppuccin-mocha').map(
				(calendar) => calendar.color
			)
		).toEqual([
			calendarPalette.find((swatch) => swatch.id === 'lavender')?.[
				'catppuccin-mocha'
			],
			calendarPalette.find((swatch) => swatch.id === 'orange')?.[
				'catppuccin-mocha'
			],
			calendarPalette.find((swatch) => swatch.id === 'purple')?.[
				'catppuccin-mocha'
			]
		]);
		expect(
			validatePresentation({
				...state,
				overrides: { ...state.overrides, [a]: { colour: 'lavender' } }
			}).overrides[a].colour
		).toBe('lavender');
	});
});
