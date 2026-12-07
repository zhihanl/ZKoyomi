import { describe, expect, it } from 'vitest';
import {
	initialPointerState,
	transitionPointer,
	type Point,
	type PointerInput,
	type PointerState,
	type PointerTarget
} from '#lib/calendar/interaction/pointer.js';

const point = (x: number, y: number): Point => ({ x, y });
const empty: PointerTarget = { kind: 'empty' };
const item: PointerTarget = { kind: 'item', itemId: 'event-1', editable: true };
const edge: PointerTarget = {
	kind: 'edge',
	itemId: 'event-1',
	editable: true,
	edge: 'start'
};

function down(target: PointerTarget) {
	return transitionPointer(initialPointerState, {
		type: 'down',
		pointerId: 1,
		point: point(10, 10),
		target
	}).state;
}

function send(
	state: PointerState,
	type: 'move' | 'up' | 'cancel',
	x: number,
	y: number
) {
	return transitionPointer(state, { type, pointerId: 1, point: point(x, y) });
}

describe('pointer interaction state machine', () => {
	it.each([empty, item])(
		'clicks the original target when movement is at most 4px',
		(target) => {
			const pending = send(down(target), 'move', 12, 12);
			expect(pending.state.phase).toBe('pending');
			const result = send(pending.state, 'up', 12, 12);
			expect(result.state).toEqual(initialPointerState);
			expect(result.effects).toMatchObject([
				{ type: 'click', gesture: { target } }
			]);
		}
	);

	it.each([
		{ target: empty, operation: 'create' },
		{ target: item, operation: 'move' }
	] as const)(
		'starts and previews $operation only beyond 4px, then commits',
		({ target, operation }) => {
			const pending = send(down(target), 'move', 14, 10);
			expect(pending.effects).toEqual([]);
			const started = send(pending.state, 'move', 14.01, 10);
			expect(started.state).toMatchObject({ phase: 'active', operation });
			expect(started.effects.map((effect) => effect.type)).toEqual([
				'start',
				'preview'
			]);
			const preview = send(started.state, 'move', 20, 30);
			expect(preview.effects).toMatchObject([
				{ type: 'preview', gesture: { current: point(20, 30) } }
			]);
			const result = send(preview.state, 'up', 21, 31);
			expect(result.state).toEqual(initialPointerState);
			expect(result.effects).toMatchObject([
				{
					type: 'commit',
					scope: 'series',
					gesture: { operation, start: point(10, 10), current: point(21, 31) }
				}
			]);
		}
	);

	it.each(['start', 'end'] as const)(
		'starts resizing the %s edge immediately',
		(side) => {
			const result = transitionPointer(initialPointerState, {
				type: 'down',
				pointerId: 1,
				point: point(10, 10),
				target: { ...edge, edge: side }
			});
			expect(result.effects).toMatchObject([
				{ type: 'start', gesture: { operation: 'resize' } }
			]);
			expect(send(result.state, 'up', 10, 10).effects).toMatchObject([
				{
					type: 'commit',
					gesture: { operation: 'resize', target: { edge: side } }
				}
			]);
		}
	);

	it.each([{ ctrlKey: true }, { metaKey: true }])(
		'uses the modifier at drop for occurrence scope',
		(modifier) => {
			const active = send(down(item), 'move', 15, 10).state;
			const result = transitionPointer(active, {
				type: 'up',
				pointerId: 1,
				point: point(15, 10),
				...modifier
			});
			expect(result.effects).toMatchObject([
				{ type: 'commit', scope: 'occurrence' }
			]);
		}
	);

	it('checks the release position even if there was no final move event', () => {
		const result = send(down(empty), 'up', 15, 10);
		expect(result.effects.map((effect) => effect.type)).toEqual([
			'start',
			'commit'
		]);
	});

	it.each([down(empty), send(down(item), 'move', 16, 10).state, down(edge)])(
		'cancels a pending or active gesture on Escape or pointer cancellation',
		(state) => {
			for (const input of [
				{ type: 'escape' },
				{ type: 'cancel', pointerId: 1, point: point(20, 20) }
			] as PointerInput[]) {
				const result = transitionPointer(state, input);
				expect(result.state).toEqual(initialPointerState);
				expect(result.effects).toEqual([{ type: 'cancel', gesture: state }]);
			}
		}
	);

	it('ignores other pointers and additional downs until the current gesture ends', () => {
		const state = down(item);
		expect(
			transitionPointer(state, {
				type: 'move',
				pointerId: 2,
				point: point(40, 40)
			})
		).toEqual({
			state,
			effects: []
		});
		expect(
			transitionPointer(state, {
				type: 'cancel',
				pointerId: 2,
				point: point(40, 40)
			}).state
		).toBe(state);
		expect(
			transitionPointer(state, {
				type: 'down',
				pointerId: 2,
				point: point(40, 40),
				target: empty
			}).state
		).toBe(state);
		expect(
			transitionPointer(initialPointerState, { type: 'escape' }).effects
		).toEqual([]);
	});

	it('opens read-only items on click but never moves or resizes them', () => {
		for (const target of [
			{ ...item, editable: false },
			{ ...edge, editable: false }
		] as PointerTarget[]) {
			expect(send(down(target), 'up', 10, 10).effects).toMatchObject([
				{ type: 'click' }
			]);
			const dragged = send(down(target), 'move', 20, 10);
			expect(dragged.effects).toEqual([]);
			expect(send(dragged.state, 'up', 10, 10).effects).toEqual([]);
		}
	});
});
