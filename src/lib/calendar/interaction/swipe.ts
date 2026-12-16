export const SWIPE_DEAD_ZONE_PX = 12;
export const SWIPE_NAVIGATE_PX = 56;

export type SwipeTracker = {
	id: number;
	startX: number;
	startY: number;
	/** Null until the dead zone is left; a vertical gesture is handed back to the browser. */
	axis: 'horizontal' | 'vertical' | null;
	navigated: boolean;
};

export type SwipeDecision = {
	tracker: SwipeTracker;
	/** The browser default (vertical scroll) should be cancelled for this move. */
	claim: boolean;
	/** 1 moves to the next range (finger travelled left), -1 to the previous. */
	navigate: -1 | 1 | null;
};

export function startSwipe(id: number, x: number, y: number): SwipeTracker {
	return { id, startX: x, startY: y, axis: null, navigated: false };
}

/**
 * Advances a single-finger swipe sample. Leaving the dead zone fixes the axis:
 * horizontal dominance claims the gesture for the rest of its life and the
 * first move past the navigation distance navigates exactly once.
 */
export function trackSwipe(
	tracker: SwipeTracker,
	x: number,
	y: number
): SwipeDecision {
	const dx = x - tracker.startX;
	const dy = y - tracker.startY;
	let axis = tracker.axis;
	if (axis === null) {
		if (Math.abs(dx) < SWIPE_DEAD_ZONE_PX && Math.abs(dy) < SWIPE_DEAD_ZONE_PX)
			return { tracker, claim: false, navigate: null };
		axis = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'horizontal' : 'vertical';
	}
	if (axis !== 'horizontal')
		return { tracker: { ...tracker, axis }, claim: false, navigate: null };
	const navigate =
		!tracker.navigated && Math.abs(dx) >= SWIPE_NAVIGATE_PX
			? dx < 0
				? 1
				: -1
			: null;
	return {
		tracker: {
			...tracker,
			axis,
			navigated: tracker.navigated || navigate !== null
		},
		claim: true,
		navigate
	};
}
