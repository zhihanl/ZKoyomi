export type ZoomLimits = { min: number; max: number };
export type ZoomState = { pxPerMin: number; scrollTop: number };
export type ZoomInput = {
	/** Wheel delta normalized to pixels. */
	deltaY: number;
	/** Pointer Y relative to the scroll container's viewport. */
	pointerY: number;
	ctrlKey?: boolean;
	metaKey?: boolean;
};

export const MAX_PX_PER_MIN = 4;
/** Guards against a hidden (zero-height) grid producing a non-positive limit. */
export const MIN_PX_PER_MIN_FLOOR = 0.1;
const MINUTES_PER_DAY = 1440;

/**
 * Zoom limits for a time grid whose visible height is `viewportHeight` pixels:
 * the minimum is the level at which the full day exactly fills that height.
 */
export function zoomLimits(viewportHeight: number): ZoomLimits {
	if (!Number.isFinite(viewportHeight) || viewportHeight < 0) {
		throw new RangeError('Zoom viewport height must be a non-negative number');
	}
	const fit = viewportHeight / MINUTES_PER_DAY;
	return {
		min: Math.min(MAX_PX_PER_MIN, Math.max(MIN_PX_PER_MIN_FLOOR, fit)),
		max: MAX_PX_PER_MIN
	};
}

export function clampZoom(pxPerMin: number, limits: ZoomLimits): number {
	return Math.min(limits.max, Math.max(limits.min, pxPerMin));
}

/**
 * Apply queued wheel samples in order once per animation frame. The caller
 * handles event cancellation, delta-mode normalization, DOM scroll clamping,
 * scheduling and persistence.
 */
export function applyZoomBatch(
	state: ZoomState,
	inputs: readonly ZoomInput[],
	limits: ZoomLimits
): ZoomState {
	if (
		!Number.isFinite(limits.min) ||
		!Number.isFinite(limits.max) ||
		limits.min <= 0 ||
		limits.max < limits.min ||
		!Number.isFinite(state.pxPerMin) ||
		state.pxPerMin <= 0 ||
		!Number.isFinite(state.scrollTop)
	) {
		throw new RangeError('Invalid zoom state or limits');
	}

	let result = state;
	for (const input of inputs) {
		if (!input.ctrlKey && !input.metaKey) continue;
		if (!Number.isFinite(input.deltaY) || !Number.isFinite(input.pointerY)) {
			throw new RangeError('Invalid zoom input');
		}
		const pxPerMin = Math.min(
			limits.max,
			Math.max(limits.min, result.pxPerMin * 1.1 ** (-input.deltaY / 100))
		);
		const anchorMin = (result.scrollTop + input.pointerY) / result.pxPerMin;
		result = { pxPerMin, scrollTop: anchorMin * pxPerMin - input.pointerY };
	}
	return result;
}
