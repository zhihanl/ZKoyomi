# source-management Specification

## Purpose

Allow users to manage multiple calendar provider connections safely from Settings while keeping server configuration and the active calendar consistent.

## Requirements

### Requirement: Multiple provider connections
Sources SHALL show separate CalDAV and Google Calendar sections supporting multiple named connections per provider. Source configuration SHALL be app-wide rather than browser-local. Editing or reconnecting a connection SHALL preserve its source identity.

#### Scenario: Add a second connection
- **WHEN** a user adds another connection for a provider already configured
- **THEN** both named connections are listed independently and supply calendars

#### Scenario: Edit a connection
- **WHEN** the user changes an existing connection's name or configuration
- **THEN** the source retains its identity and unrelated connections remain unchanged

### Requirement: CalDAV configuration and testing
The system SHALL provide CalDAV URL and supported authentication configuration controls, including username/password and bearer credentials as applicable. Users SHALL be able to test a draft connection without saving it. Invalid configuration, authentication failures, and discovery failures SHALL produce actionable feedback without claiming success.

#### Scenario: Test without saving
- **WHEN** the user successfully tests an unsaved CalDAV draft
- **THEN** the UI reports success and persisted connections remain unchanged

#### Scenario: Invalid credentials
- **WHEN** a CalDAV test fails authentication
- **THEN** the UI reports the failure without exposing credentials

### Requirement: Credential-safe editing
Source-management responses SHALL expose only safe editable metadata and credential-presence indicators, never stored secrets. Keeping credentials unchanged during an edit SHALL preserve them; replacing or clearing credentials SHALL require an explicit action. Secrets SHALL NOT be stored in browser persistence or included in logs or error messages.

#### Scenario: Rename without replacing credentials
- **WHEN** the user saves a new name without requesting a credential change
- **THEN** the connection retains its credentials and the response does not contain them

### Requirement: Durable source persistence
Successful source changes SHALL be durably persisted before being acknowledged and become available without an app restart. Validation or persistence failures SHALL leave the last committed configuration intact and report failure. Concurrent saves SHALL NOT silently overwrite another committed change.

#### Scenario: Persistence fails
- **WHEN** a connection save cannot be durably written
- **THEN** the UI reports failure and previously configured connections remain active

#### Scenario: Stale edit
- **WHEN** a user submits an edit based on a configuration version superseded by another save
- **THEN** the system reports a conflict instead of overwriting the newer configuration

### Requirement: Existing source configuration compatibility
The system SHALL load existing file-configured connections and preserve their identities, credentials, and optional calendar metadata through unrelated settings edits. Existing environment-based development sources SHALL remain available before any source file is saved.

#### Scenario: Manage an existing configuration
- **WHEN** the app starts with a valid existing source file
- **THEN** its connections appear in Sources and their calendars remain available

### Requirement: Remove local connection without deleting remote data
Removing a connection SHALL require confirmation and remove only local configuration and associated local cached data. It SHALL NOT delete remote calendars, events, or tasks.

#### Scenario: Remove a connection
- **WHEN** the user confirms removal of a connection
- **THEN** the connection and its items disappear from the app while remote calendar data remains unchanged

### Requirement: Live source reconciliation
After source changes, the system SHALL refresh provider state, calendar lists, and loaded items so obsolete credentials and removed-source data are no longer used. Unrelated visibility preferences SHALL remain intact. A refresh failure SHALL be reported separately from a successfully persisted change.

#### Scenario: Remove source with cached items
- **WHEN** a connection with visible cached items is removed
- **THEN** its items and calendars are pruned even if another provider cannot refresh

### Requirement: Deployment access boundary
Deployments exposing source management SHALL protect the entire app through an authenticated reverse proxy, including API and OAuth routes. Source mutations SHALL additionally reject cross-origin requests. Application sign-in SHALL NOT be introduced by this capability.

#### Scenario: Unauthenticated request at the proxy
- **WHEN** an unauthenticated client requests source management through the deployed proxy
- **THEN** the proxy denies access before forwarding to the app

#### Scenario: Cross-origin mutation
- **WHEN** a source mutation originates from an untrusted origin
- **THEN** the app rejects it without changing source configuration
