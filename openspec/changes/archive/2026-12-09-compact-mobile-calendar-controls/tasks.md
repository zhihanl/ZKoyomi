## 1. Compact toolbar

- [x] 1.1 Hide the mobile calendar's date visually and use one toolbar row, preserving accessible date navigation and visible desktop/task titles; verify mobile and calendar browser tests.

## 2. Raise floating controls

- [x] 2.1 Share the raised dock offset with scroll clearance and hide translation; verify exact zero/nonzero-inset positioning, fully hidden dock geometry, and final calendar/task entry reachability in browser tests.

## 3. Documentation and validation

- [x] 3.1 Update the mobile user guide to match the toolbar and dock behavior and review against the spec.
- [x] 3.2 Format changed files, run static checks and cross-browser focused regressions, and validate the OpenSpec change.

## Verification

- Chromium mobile suite: eight tests passed, including pinch zoom, dock hide geometry, and final calendar/task entry clearance.
- Compact toolbar and raised dock/task clearance: six tests passed across Chromium, Firefox, and WebKit.
- Mobile drawer and restored desktop heading: two calendar tests passed.
- Svelte/TypeScript checks, lint, formatting, and strict OpenSpec validation passed.
- Physical iOS Safari and Home Screen geometry still require confirmation after deployment; viewport metadata is unchanged from v0.9.2.

## Workflow follow-up

- Archive via `just archive compact-mobile-calendar-controls` and confirm spec/changelog persistence.
- Commit, push, and release with `just release patch`.
