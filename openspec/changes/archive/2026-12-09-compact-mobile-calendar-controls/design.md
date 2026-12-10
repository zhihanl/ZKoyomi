## Context

v0.9.2 restored iOS-managed viewport fitting and removed the bottom gap. The latest screenshot confirms that fix while showing an oversized two-row header and low floating controls. Preserve viewport metadata and system status-bar management.

## Goals / Non-Goals

Use a single mobile calendar toolbar row and give both floating controls more breathing room at the bottom. Keep calendar date context accessible, task titles visible, desktop appearance unchanged, and the final calendar hour and task reachable. Do not alter pinch zoom, dock scroll detection, or quick-entry submission behavior.

## Decisions

- Visually hide only the calendar's mobile h1, retaining its full date as an accessible heading. Let the existing day heading provide visible date context. Reuse the toolbar's flex layout rather than moving controls or removing the task heading.
- Define one shared mobile dock bottom offset of 32px plus the browser-reported safe-area inset. Derive calendar/task scroll clearance and offscreen dock translation from it so raising the controls does not cover the final entries or leave part of the hidden dock visible.
- Prevent the task list's flex item from shrinking below its content. Otherwise long lists overflow past their bottom padding and the shared dock clearance cannot keep the last task visible.
- Verify one-row toolbar geometry at 320px and 390px, including safe-area insets, accessible date navigation, unchanged desktop/task headings, exact dock clearance, and bottom-of-list reachability in browser tests.

## Risks / Trade-offs

- Less visible date context in the toolbar is intentional; the grid's day heading remains and assistive technology retains the full date.
- Browser-controlled safe-area insets can be zero on iOS; the 32px base spacing applies even then, without device-specific viewport guesses.
