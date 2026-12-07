import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';

describe('Temporal time-zone arithmetic', () => {
	it('preserves local time when adding a day across daylight saving time', () => {
		const beforeTransition = Temporal.ZonedDateTime.from(
			'2026-03-07T12:00-07:00[America/Edmonton]'
		);
		const afterTransition = beforeTransition.add({ days: 1 });

		expect(afterTransition.hour).toBe(12);
		expect(afterTransition.offset).toBe('-06:00');
	});
});
