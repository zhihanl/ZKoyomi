## ADDED Requirements

### Requirement: Server-independent CalDAV task retrieval

The system SHALL retrieve CalDAV tasks for the calendar grid without a server-side VTODO `time-range` filter, downloading each task-capable collection's VTODO objects once per collection version and sharing that download between grid ranges and task views. Event retrieval MAY continue to use a server `time-range`. Recurrence expansion and range filtering of tasks SHALL be performed by the app.

#### Scenario: Grid range after a task-view load

- **WHEN** task views have loaded a collection and the user then scrolls the grid to a new range before the collection changes
- **THEN** no further VTODO REPORT is sent and the new range is parsed from the cached objects

#### Scenario: Collection changes

- **WHEN** the collection's ctag or sync token changes
- **THEN** the next grid or task-view load downloads the VTODO objects again

#### Scenario: Server filter ignores recurrence

- **WHEN** a server's VTODO time-range filter would return no objects for a recurring task whose master lies before the range
- **THEN** the grid still shows the occurrences inside the range because no server time-range was requested for tasks

### Requirement: Item source inspection

The system SHALL expose `GET /api/items/:id/source` returning the provider's stored representation of the item's object: for CalDAV, `contentType` `text/calendar` with the complete calendar object text, its `href`, and `etag`; for Google, `contentType` `application/json` with the event resource serialized as indented JSON and its `etag`. The endpoint SHALL enforce the same calendar and source resolution as item edits, SHALL return 404 for unknown objects, and SHALL NOT cache or log the returned data.

#### Scenario: CalDAV source

- **WHEN** a client requests the source of a CalDAV recurring task occurrence
- **THEN** the response contains the whole `.ics` object the occurrence came from, including the master and any overrides

#### Scenario: Google source

- **WHEN** a client requests the source of a Google event
- **THEN** the response contains that event resource as JSON

#### Scenario: Missing object

- **WHEN** the referenced object no longer exists on the provider
- **THEN** the endpoint responds 404 with a JSON error
