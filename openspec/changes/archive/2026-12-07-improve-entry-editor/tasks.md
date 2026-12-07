# Tasks

## 1. Entry data and capabilities

- [x] 1.1 Inventory Google event and CalDAV VEVENT/VTODO field and scheduling support, and define a typed capability matrix; verify provider-specific unavailable fields and notification behavior with fixtures or provider documentation.
- [x] 1.2 Extend normalized item, draft, patch, and capability contracts with optional fields and explicit clear/preserve semantics; verify old requests remain valid and invalid or unsupported writes are rejected with focused `just test` cases.
- [x] 1.3 Define common recurrence representations and lossless custom-rule detection, including series versus occurrence semantics; verify daily, weekly, monthly, yearly, custom, and exception cases through `just test`.
- [x] 1.4 Extend client item serialization and state to carry supported details and capability information without losing unchanged values; verify creation, partial updates, and refresh with `just test`.

## 2. Provider mapping and safe writes

- [x] 2.1 Implement Google event read/create/update mappings for supported descriptive, availability, visibility, time-zone, and reminder fields; verify mocked round trips, explicit clears, and preservation of untouched values through `just test`.
- [x] 2.2 Implement CalDAV event and task mappings for safely representable descriptive fields and reminders; verify VEVENT/VTODO round trips, untouched properties and alarms, and task timing shapes through `just test` against fixtures and Radicale.
- [x] 2.3 Implement common recurrence creation and series changes for supported providers, preserving custom rules and exceptions on unrelated edits; verify recurrence expansion, unsupported rules, and occurrence behavior through `just test`.
- [x] 2.4 Implement participant mappings and provider-specific notification control with explicit consent and safe unsupported behavior; verify decline sends no notification-triggering operation, confirmed requests use the right provider options, and unrelated edits preserve participants through `just test`.
- [x] 2.5 Verify time-zone change semantics, DST transitions, all-day dates, existing ETags, and provider error handling through focused `just test` cases.

## 3. Draft preview and anchored editor

- [x] 3.1 Separate persistent editor draft from pointer previews and render timed/all-day blocks from valid draft fields; verify drag, click, field changes, dismissal, successful save, and failed save through `just test-e2e`.
- [x] 3.2 Replace the fixed side panel with an anchored editor for new and existing items; verify both sides of the viewport, all-day and overflow entries, scrolling, zooming, resizing, and narrow-screen fallback through `just test-e2e`.
- [x] 3.3 Add keyboard/toolbar fallback placement, Escape and outside-dismiss behavior, keyboard focus restoration, and read-only protections; verify keyboard, shortcut, and settings interactions through `just test-e2e`.
- [x] 3.4 Arrange destination and type selectors in the editor header, filter compatible writable calendars, and preserve the type of existing items; verify type switches and no-compatible-calendar errors through `just test-e2e`.
- [x] 3.5 Style the floating editor and draft to match the reference: color swatch and header controls, prominent title, icon-aligned grouped rows, dividers, and dashed translucent draft; compare a desktop screenshot with the reference and verify ordering, theme contrast, narrow-screen reflow, and accessible actions through `just test-e2e`.

## 4. Type-specific fields and user guidance

- [x] 4.1 Add event and task controls for supported time zone, recurrence, location, participants, description, and reminders; verify field visibility, round trips, and unsupported states through `just test-e2e`.
- [x] 4.2 Add supported event availability and visibility controls and retain task completion; verify event/task switching and existing item editing through `just test-e2e`.
- [x] 4.3 Add explicit participant notification confirmation and clear disclosure of provider limitations; verify confirmation and decline flows through `just test-e2e`.
- [x] 4.4 Document the editor, field and provider limitations, recurrence scope, time-zone behavior, and invitation semantics in README; verify the documentation matches the implemented controls.

## 5. Integrated verification

- [x] 5.1 Run `just validate` and verify type checks, unit/integration tests, lint, and browser tests pass, including existing calendar interactions and provider behavior.
- [x] 5.2 Run `openspec validate improve-entry-editor --strict` and verify every scenario is covered; record any live-provider scheduling checks that require credentials and were not performed.

Live-provider scheduling checks were not performed because live Google credentials and participant delivery credentials were not available; provider behavior is covered by mocked tests.
