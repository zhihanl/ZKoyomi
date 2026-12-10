import { describe, expect, it } from 'vitest';
import {
	applyZoomBatch,
	clampZoom,
	zoomLimits
} from '#lib/calendar/interaction/zoom.js';

const limits = { min: 0.25, max: 4 };

describe('fit-to-height zoom limits', () => {
	it('sets the minimum so 24 hours fill the visible height', () => {
		expect(zoomLimits(720)).toEqual({ min: 0.5, max: 4 });
		expect(zoomLimits(1080).min).toBeCloseTo(0.75);
	});

	it('keeps a positive floor for a hidden grid', () => {
		expect(zoomLimits(0)).toEqual({ min: 0.1, max: 4 });
		expect(() =>
			applyZoomBatch({ pxPerMin: 1, scrollTop: 0 }, [], zoomLimits(0))
		).not.toThrow();
	});

	it('never raises the minimum above the maximum', () => {
		expect(zoomLimits(10_000)).toEqual({ min: 4, max: 4 });
	});

	it('rejects invalid heights and clamps remembered zoom', () => {
		expect(() => zoomLimits(-1)).toThrow(RangeError);
		expect(() => zoomLimits(NaN)).toThrow(RangeError);
		expect(clampZoom(0.3, zoomLimits(720))).toBe(0.5);
		expect(clampZoom(2, zoomLimits(720))).toBe(2);
		expect(clampZoom(9, zoomLimits(720))).toBe(4);
	});
});

describe('cursor-anchored zoom', () => {
	it('scales rows proportionally and follows a moving touch midpoint', () => {
		const start = { pxPerMin: 1, scrollTop: 500 };
		const enlarged = applyZoomBatch(
			start,
			[{ scale: 2, previousPointerY: 200, pointerY: 230 }],
			limits
		);
		expect(enlarged.pxPerMin).toBe(2);
		expect((enlarged.scrollTop + 230) / enlarged.pxPerMin).toBe(700);
		expect(
			applyZoomBatch(
				enlarged,
				[{ scale: 0.5, previousPointerY: 230, pointerY: 200 }],
				limits
			)
		).toEqual(start);
	});

	it('clamps pinch zoom and reverses immediately after reaching a limit', () => {
		const result = applyZoomBatch(
			{ pxPerMin: 1, scrollTop: 500 },
			[
				{ scale: 10, previousPointerY: 200, pointerY: 200 },
				{ scale: 0.5, previousPointerY: 200, pointerY: 200 }
			],
			limits
		);
		expect(result.pxPerMin).toBe(2);
		expect((result.scrollTop + 200) / result.pxPerMin).toBe(700);
		expect(
			applyZoomBatch(
				result,
				[{ scale: 0.01, previousPointerY: 200, pointerY: 200 }],
				limits
			).pxPerMin
		).toBe(limits.min);
	});

	it('rejects invalid pinch scales and midpoint coordinates', () => {
		for (const input of [
			{ scale: 0, previousPointerY: 200, pointerY: 200 },
			{ scale: -1, previousPointerY: 200, pointerY: 200 },
			{ scale: Infinity, previousPointerY: 200, pointerY: 200 },
			{ scale: 2, previousPointerY: NaN, pointerY: 200 },
			{ scale: 2, previousPointerY: 200, pointerY: NaN }
		]) {
			expect(() =>
				applyZoomBatch({ pxPerMin: 1, scrollTop: 500 }, [input], limits)
			).toThrow(RangeError);
		}
	});

	it('anchors the time under the pointer for Ctrl and Meta wheel input', () => {
		for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) {
			const start = { pxPerMin: 1, scrollTop: 500 };
			const result = applyZoomBatch(
				start,
				[{ deltaY: -100, pointerY: 200, ...modifier }],
				limits
			);
			expect(result.pxPerMin).toBeCloseTo(1.1);
			expect((result.scrollTop + 200) / result.pxPerMin).toBeCloseTo(700);
		}
	});

	it('leaves unmodified scrolling unchanged', () => {
		const start = { pxPerMin: 1, scrollTop: 500 };
		expect(
			applyZoomBatch(start, [{ deltaY: -100, pointerY: 200 }], limits)
		).toBe(start);
	});

	it('clamps both limits while retaining the anchor', () => {
		for (const [deltaY, expected] of [
			[-10000, 4],
			[10000, 0.25]
		]) {
			const result = applyZoomBatch(
				{ pxPerMin: 1, scrollTop: 500 },
				[{ deltaY, pointerY: 200, ctrlKey: true }],
				limits
			);
			expect(result.pxPerMin).toBe(expected);
			expect((result.scrollTop + 200) / result.pxPerMin).toBeCloseTo(700);
		}
	});

	it('applies queued samples in order with their own anchors and clamps', () => {
		const start = { pxPerMin: 1, scrollTop: 500 };
		const inputs = [
			{ deltaY: -10000, pointerY: 50, ctrlKey: true },
			{ deltaY: 100, pointerY: 250, metaKey: true }
		];
		const first = applyZoomBatch(start, inputs.slice(0, 1), limits);
		const sequential = applyZoomBatch(first, inputs.slice(1), limits);
		const batch = applyZoomBatch(start, inputs, limits);
		expect(batch).toEqual(sequential);
		expect(batch.pxPerMin).toBeCloseTo(4 / 1.1);
		expect((batch.scrollTop + 250) / batch.pxPerMin).toBeCloseTo(
			(first.scrollTop + 250) / first.pxPerMin
		);
	});

	it('rejects invalid limits, state, and modified wheel values', () => {
		expect(() =>
			applyZoomBatch({ pxPerMin: 1, scrollTop: 0 }, [], { min: 0, max: 1 })
		).toThrow(RangeError);
		expect(() =>
			applyZoomBatch({ pxPerMin: 0, scrollTop: 0 }, [], limits)
		).toThrow(RangeError);
		expect(() =>
			applyZoomBatch(
				{ pxPerMin: 1, scrollTop: 0 },
				[{ deltaY: NaN, pointerY: 0, ctrlKey: true }],
				limits
			)
		).toThrow(RangeError);
	});
});
