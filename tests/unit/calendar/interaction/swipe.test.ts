import { describe, expect, it } from 'vitest';
import {
	SWIPE_DEAD_ZONE_PX,
	SWIPE_NAVIGATE_PX,
	startSwipe,
	trackSwipe
} from '#lib/calendar/interaction/swipe.js';

describe('time grid swipe tracking', () => {
	it('navigates once per gesture after horizontal travel dominates', () => {
		let tracker = startSwipe(1, 200, 300);
		let step = trackSwipe(tracker, 200 - SWIPE_DEAD_ZONE_PX + 1, 300);
		expect(step).toMatchObject({ claim: false, navigate: null });
		expect(step.tracker.axis).toBeNull();

		step = trackSwipe(step.tracker, 180, 304);
		expect(step).toMatchObject({ claim: true, navigate: null });
		expect(step.tracker.axis).toBe('horizontal');

		step = trackSwipe(step.tracker, 200 - SWIPE_NAVIGATE_PX, 310);
		expect(step).toMatchObject({ claim: true, navigate: 1 });

		step = trackSwipe(step.tracker, 60, 320);
		expect(step).toMatchObject({ claim: true, navigate: null });

		tracker = startSwipe(2, 100, 300);
		step = trackSwipe(tracker, 100 + SWIPE_NAVIGATE_PX, 300);
		expect(step.navigate).toBe(-1);
	});

	it('hands a vertical or diagonal gesture back to the browser for good', () => {
		let step = trackSwipe(startSwipe(1, 200, 300), 205, 330);
		expect(step).toMatchObject({ claim: false, navigate: null });
		expect(step.tracker.axis).toBe('vertical');
		step = trackSwipe(step.tracker, 60, 330);
		expect(step).toMatchObject({ claim: false, navigate: null });

		step = trackSwipe(startSwipe(1, 200, 300), 180, 286);
		expect(step.tracker.axis).toBe('vertical');
	});
});
