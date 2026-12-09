# Spec Delta

## MODIFIED Requirements

### Requirement: Quick-add task
Each task view with a writable destination SHALL show a quick-add input at the top that accepts natural-language quick entry as specified by `quick-entry`, with its preview beneath. The view SHALL supply the defaults: kind task; undated from Inbox and calendar views, date-only on the view's date from Today and Tomorrow; the viewed calendar in calendar views and the default task calendar elsewhere. Clauses in the text SHALL override those defaults.

#### Scenario: Add to Inbox
- **WHEN** the user types a title in Inbox quick-add and presses Enter
- **THEN** an undated task is created in the default task calendar, appears in Inbox, and the input clears and stays focused

#### Scenario: Add to Tomorrow
- **WHEN** the user submits a title from Tomorrow quick-add
- **THEN** a date-only task due tomorrow is created and appears in Tomorrow

#### Scenario: Add to a calendar list
- **WHEN** the user submits a title from a calendar task view
- **THEN** an undated task is created in that calendar

#### Scenario: Override the view's defaults
- **WHEN** the user submits `Dentist tomorrow 3pm #Personal` from Inbox
- **THEN** a task starting at 15:00 tomorrow is created in the Personal calendar and Inbox no longer lists it

#### Scenario: Quick-add failure
- **WHEN** the provider rejects a quick-added task
- **THEN** the task is not shown, an error is reported, and the typed text is restored

#### Scenario: Read-only calendar list
- **WHEN** the viewed calendar is read-only
- **THEN** quick-add is not offered
