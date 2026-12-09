# Tasks

## 1. Search API

- [x] 1.1 Add CalDAV and Google title-search provider functions (no time range, series collapsed to masters) and a `searchItems` service that filters titles case-insensitively, merges results, computes each series' display occurrence, and tolerates single-provider failures; expose it as `GET /api/search?q=`. Verify with unit and Radicale integration tests.

## 2. Shared task checkbox

- [x] 2.1 Extract the grid's calendar-colored task checkbox into a shared component or stylesheet and use it on the grid and in `TaskListView` rows without changing checkbox labels or behavior; verify with existing task and calendar tests.

## 3. Search dialog

- [x] 3.1 Add the toolbar search button beside date navigation, the `/` shortcut, and the search dialog with debounced querying, result ordering, event dot / task checkbox rows, struck-through completed tasks, in-place completion, loading, empty, partial-failure, and capped states, and keyboard navigation; verify with browser tests.
- [x] 3.2 Implement result navigation: focus the entry's date in the current view mode, scroll it into view, and open its editor; route undated tasks to Inbox with the task in view; verify dated, undated, recurring, and read-only cases with browser tests.

## 4. Documentation and integration

- [x] 4.1 Document search and the `/` shortcut in the user guide and the new endpoint in the API docs.
- [x] 4.2 Format changed files, run project checks and focused tests, and validate the OpenSpec change.
