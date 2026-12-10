## 1. Restore the system-managed viewport

- [x] 1.1 Restore the default viewport and status bar without changing Home Screen installation or the theme. Verify served metadata and keep the mobile toolbar and grid layout checks passing in Chromium, WebKit, and Firefox.
- [x] 1.2 Document the system-managed status bar and safe areas in the user guide, matching the updated capability scenarios.

## 2. Validate

- [x] 2.1 Format changed files, run static checks and targeted pinch regressions, and strictly validate the change.

## Verification

- Viewport metadata and responsive layout: six tests passed across Chromium, Firefox, and WebKit.
- Touchscreen zoom: three Chromium and two WebKit tests passed; native touch injection requires Chromium.
- Formatting, Svelte and TypeScript checks, and strict OpenSpec validation passed.

## Workflow follow-up

- Archive via `just archive restore-ios-viewport` and confirm the specs and changelog are synchronized.
- Confirm Safari and Home Screen chrome on a physical iPhone after deployment.
