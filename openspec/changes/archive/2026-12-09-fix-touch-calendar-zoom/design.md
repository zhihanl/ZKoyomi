## Context

See proposal.md for motivation. The calendar batches modifier-wheel input once per animation frame and updates both the reactive pixels-per-minute value and grid CSS before adjusting scroll position. Touch pointers currently arm long-press editing; there is no touchscreen zoom path.

## Goals / Non-Goals

Support proportional two-finger zoom on iOS and other touchscreens using existing zoom limits, rendering, storage, and visible storage-error reporting. Preserve native one-finger scrolling and desktop controls. Do not disable browser zoom outside the timed grid or redesign drag editing.

## Decisions

- Use non-passive TouchEvent listeners on the timed scroller with native pan permissions but no native pinch zoom. Unlike pointer-only tracking, touch tracking survives pointer cancellation when the browser takes over scrolling. Cancel only multi-touch gesture defaults, not ordinary one-finger scrolling.
- Feed distance ratios and previous/current midpoint coordinates through the existing animation-frame zoom queue. Do not approximate pinch with arbitrary wheel deltas or maintain a second rendering/persistence implementation.
- Cancel pending/active editing when multiple fingers are detected. Track finger identifiers; rebaseline when fingers are added or removed, and suppress editing until all fingers lift.
- Test proportional row geometry, moving midpoint anchoring, bounds, persistence, gesture cancellation, and untouched single-finger behavior. Run browser coverage in Chromium and WebKit; synthetic touch tests do not replace physical iOS testing.

## Risks / Trade-offs

- Browser gesture arbitration differs from synthetic events -> use scoped touch-action and explicit non-passive listeners, run WebKit coverage, and disclose physical-device validation limits.
- Lifting/replacing fingers can cause jumps or edits -> clear/rebaseline pinch samples and cancel the long-press interaction.
- Scroll positions clamp at grid edges -> retain existing DOM clamping; midpoint anchoring is exact away from scroll boundaries.

## Safari and Home Screen layout follow-up

The existing mobile toolbar keeps its heading and all controls on one flex row; the heading shrinks to a few characters and clamps to two lines. Its top safe-area padding is also included in a 64px minimum rather than reserved separately. The drawer assumes a fixed header height.

Use separate heading and control rows on narrow calendar screens, keep task headers compact, and bind the actual toolbar height for the drawer offset. Remove heading line clamping on mobile. Scope safe-area content insets without subtracting them from the application surface.

Anchor the application shell to all viewport edges rather than sizing it independently with dynamic viewport units, and paint the root canvas in the active theme. This avoids an independently sized shell leaving the viewport background exposed. Do not change the viewport meta tag to disable accessibility zoom or add user-agent-specific viewport calculations. Check layout in both browser engines with resized viewports and injected safe-area CSS variables; physical Safari chrome and Home Screen behavior still require device verification.
