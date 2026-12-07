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
