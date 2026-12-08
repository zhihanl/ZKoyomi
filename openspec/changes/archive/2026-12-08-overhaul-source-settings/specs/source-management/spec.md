## MODIFIED Requirements

### Requirement: Multiple provider connections
Sources SHALL initially show CalDAV and Google Calendar buttons; selecting a provider SHALL reveal its settings below and hide the other provider's settings. Each provider SHALL support multiple named connections separated by visible lines. Source configuration SHALL be app-wide rather than browser-local. Renaming or reconnecting a connection SHALL preserve its source identity.

#### Scenario: Add a second connection
- **WHEN** a user adds another connection for a provider already configured
- **THEN** both named connections are listed independently and supply calendars

#### Scenario: Edit a connection
- **WHEN** the user changes an existing connection's name
- **THEN** the source retains its identity and unrelated connections remain unchanged

#### Scenario: Switch providers
- **WHEN** the user selects Google Calendar after viewing CalDAV
- **THEN** Google Calendar settings appear below the provider buttons and CalDAV settings are hidden

#### Scenario: Distinguish connections
- **WHEN** a provider has multiple connections
- **THEN** a visible line separates each connection's settings from the next

### Requirement: CalDAV configuration and testing
The system SHALL provide CalDAV URL and supported authentication configuration controls in a centered dialog when adding a connection, including a direct optional password field for Basic and Digest and bearer credentials as applicable. Users SHALL be able to test a draft connection without saving it. Invalid configuration, authentication failures, and discovery failures SHALL produce actionable feedback without claiming success. Existing connection details SHALL be changed by removing and re-adding the connection rather than editing them in Settings.

#### Scenario: Test without saving
- **WHEN** the user successfully tests an unsaved CalDAV draft
- **THEN** the UI reports success and persisted connections remain unchanged

#### Scenario: Invalid credentials
- **WHEN** a CalDAV test fails authentication
- **THEN** the UI reports the failure without exposing credentials

#### Scenario: Replace connection details
- **WHEN** a user needs to change an existing CalDAV URL or credentials
- **THEN** Settings offers removal and adding a new connection, not editing those details in place

### Requirement: Live source reconciliation
After source or calendar-selection changes, the system SHALL refresh provider state, calendar lists, and loaded items so obsolete credentials, removed-source data, and disabled calendars are no longer used. Unrelated visibility preferences SHALL remain intact. A refresh failure SHALL be reported separately from a successfully persisted change.

#### Scenario: Remove source with cached items
- **WHEN** a connection with visible cached items is removed
- **THEN** its items and calendars are pruned even if another provider cannot refresh

#### Scenario: Disable a calendar with cached items
- **WHEN** a user disables a calendar
- **THEN** its cached items and task history disappear from active views and selectors without deleting remote data

#### Scenario: Reconcile another browser
- **WHEN** another open browser refreshes its source state after a calendar selection changes
- **THEN** it applies the shared selection and removes disabled calendar data from its active views

## ADDED Requirements

### Requirement: Accessible connection renaming
Each connection SHALL have a small, accessibly named rename icon next to its name in place of the Edit button. Activating it SHALL allow editing the name in place without opening a separate form, and leaving the input or pressing Enter SHALL save it. Renaming SHALL change only the connection name and preserve its configuration, credentials, calendar selection, and identity.

#### Scenario: Rename a CalDAV connection
- **WHEN** a user renames a CalDAV connection using its rename icon
- **THEN** its new name is saved without changing the URL, credentials, calendar selection, or identity

### Requirement: App-wide calendar selection
Each connection SHALL be displayed in a box with an accessible remove icon that opens a centered confirmation dialog. It SHALL offer an accessible multi-select dropdown listing all calendars discovered for that connection, including disabled ones, with their colors and selection states. Selecting or deselecting a calendar SHALL immediately and durably update its app-wide enabled state without changing provider data. Existing and newly discovered calendars SHALL be enabled unless explicitly disabled.

#### Scenario: Disable and re-enable calendars
- **WHEN** a user deselects a calendar and later reopens the same connection's dropdown
- **THEN** the disabled calendar remains listed and can be selected again

#### Scenario: New calendar discovered
- **WHEN** a previously unknown calendar is discovered for a connection
- **THEN** it is enabled without changing the user's existing selections

#### Scenario: Existing configuration
- **WHEN** a connection has no saved calendar selection
- **THEN** its calendars are enabled and its previous per-browser grid visibility preferences remain intact

#### Scenario: All calendars disabled
- **WHEN** the user deselects every calendar in a connection
- **THEN** the connection remains configured and its dropdown still permits re-enabling those calendars

### Requirement: Disabled calendar exclusion
Disabled calendars SHALL be excluded from normal calendar and task data, lists, creation and move destinations, and item operations across the app. A disabled calendar SHALL remain discoverable in its connection's selection dropdown. Disabling SHALL NOT delete or alter remote calendars, events, or tasks.

#### Scenario: Disabled task calendar
- **WHEN** a task-capable calendar is disabled
- **THEN** its tasks and completed history are absent from task views and its calendar is unavailable as a task destination

#### Scenario: Stale item operation
- **WHEN** an item operation refers to a calendar that has since been disabled
- **THEN** the operation is rejected without changing remote data

### Requirement: Calendar selection failure handling
Calendar discovery and selection persistence failures SHALL be reported without claiming success or replacing the last saved selection. Selection saves SHALL reject stale revisions rather than silently overwriting concurrent changes.

#### Scenario: Connection discovery fails
- **WHEN** discovery for a connection fails
- **THEN** the user sees an actionable error and the saved enabled states remain unchanged

#### Scenario: Concurrent selection changes
- **WHEN** a selection is saved using a superseded source revision
- **THEN** the save reports a conflict and leaves the newer configuration intact

#### Scenario: Temporarily unavailable calendar
- **WHEN** a previously disabled calendar is absent from a successful discovery and later returns
- **THEN** it remains disabled until explicitly re-enabled
