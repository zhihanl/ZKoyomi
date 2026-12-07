export type Point = { x: number; y: number };

export type PointerTarget =
	| { kind: 'empty' }
	| { kind: 'item'; itemId: string; editable: boolean }
	| {
			kind: 'edge';
			itemId: string;
			editable: boolean;
			edge: 'start' | 'end';
	  };

export type PointerSample = {
	pointerId: number;
	point: Point;
	ctrlKey?: boolean;
	metaKey?: boolean;
};

export type PointerInput =
	| ({ type: 'down'; target: PointerTarget } & PointerSample)
	| ({ type: 'move' | 'up' | 'cancel' } & PointerSample)
	| { type: 'escape' };

export type Gesture = {
	pointerId: number;
	target: PointerTarget;
	start: Point;
	current: Point;
};

export type PointerState =
	| { phase: 'idle' }
	| ({
			phase: 'pending';
			operation: 'create' | 'move';
			movedBeyondThreshold: boolean;
	  } & Gesture)
	| ({ phase: 'active'; operation: 'create' | 'move' | 'resize' } & Gesture);

export type PointerEffect =
	| { type: 'start' | 'preview'; gesture: ActiveGesture }
	| { type: 'click'; gesture: Gesture }
	| { type: 'commit'; gesture: ActiveGesture; scope: 'series' | 'occurrence' }
	| { type: 'cancel'; gesture: Exclude<PointerState, { phase: 'idle' }> };

export type ActiveGesture = Extract<PointerState, { phase: 'active' }>;
export type PointerTransition = {
	state: PointerState;
	effects: PointerEffect[];
};

export const DRAG_THRESHOLD_PX = 4;
export const initialPointerState: PointerState = { phase: 'idle' };

/**
 * Coordinates must be in the same viewport-relative pixel space. The caller owns
 * pointer capture, hit testing, touch long-press, previews, and persistence.
 */
export function transitionPointer(
	state: PointerState,
	input: PointerInput
): PointerTransition {
	if (input.type === 'escape') {
		return state.phase === 'idle'
			? { state, effects: [] }
			: {
					state: initialPointerState,
					effects: [{ type: 'cancel', gesture: state }]
				};
	}

	if (input.type === 'down') {
		if (state.phase !== 'idle') return { state, effects: [] };
		const gesture: Gesture = {
			pointerId: input.pointerId,
			target: input.target,
			start: { ...input.point },
			current: { ...input.point }
		};
		if (input.target.kind === 'edge' && input.target.editable) {
			const active: ActiveGesture = {
				...gesture,
				phase: 'active',
				operation: 'resize'
			};
			return { state: active, effects: [{ type: 'start', gesture: active }] };
		}
		return {
			state: {
				...gesture,
				phase: 'pending',
				operation: input.target.kind === 'empty' ? 'create' : 'move',
				movedBeyondThreshold: false
			},
			effects: []
		};
	}

	if (state.phase === 'idle' || input.pointerId !== state.pointerId) {
		return { state, effects: [] };
	}

	if (input.type === 'cancel') {
		return {
			state: initialPointerState,
			effects: [{ type: 'cancel', gesture: state }]
		};
	}

	const current = { ...input.point };
	let next: Exclude<PointerState, { phase: 'idle' }> = { ...state, current };
	const effects: PointerEffect[] = [];
	if (next.phase === 'pending') {
		const movedBeyondThreshold =
			next.movedBeyondThreshold ||
			Math.hypot(current.x - next.start.x, current.y - next.start.y) >
				DRAG_THRESHOLD_PX;
		if (
			movedBeyondThreshold &&
			(next.target.kind === 'empty' || next.target.editable)
		) {
			next = {
				phase: 'active',
				operation: next.operation,
				pointerId: next.pointerId,
				target: next.target,
				start: next.start,
				current: next.current
			};
			effects.push({ type: 'start', gesture: next });
		} else {
			next = { ...next, movedBeyondThreshold };
		}
	}

	if (input.type === 'move') {
		if (next.phase === 'active')
			effects.push({ type: 'preview', gesture: next });
		return { state: next, effects };
	}

	if (next.phase === 'pending') {
		if (!next.movedBeyondThreshold)
			effects.push({ type: 'click', gesture: next });
	} else {
		effects.push({
			type: 'commit',
			gesture: next,
			scope: input.ctrlKey || input.metaKey ? 'occurrence' : 'series'
		});
	}
	return { state: initialPointerState, effects };
}
