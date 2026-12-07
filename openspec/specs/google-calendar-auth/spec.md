# google-calendar-auth Specification

## Purpose

Connect Google Calendar accounts through an interactive authorization flow while keeping provider credentials server-side and preserving stable source identities.

## Requirements

### Requirement: Google sign-in entry point
The Google Calendar section SHALL provide Sign in with Google for adding connections and reconnecting existing ones. OAuth client configuration and the public callback URL SHALL be deployment-configured, not entered as user credentials in Settings.

#### Scenario: Missing deployment configuration
- **WHEN** a user attempts Google sign-in without required OAuth deployment configuration
- **THEN** the UI explains that deployment setup is required and creates no connection

### Requirement: Browser-bound authorization
The system SHALL bind each authorization attempt to the initiating browser using unpredictable, expiring, single-use state and PKCE. The callback SHALL reject missing, mismatched, expired, or replayed authorization state before exchanging a code or updating a connection. Return destinations SHALL be restricted to the app.

#### Scenario: Forged callback
- **WHEN** a callback contains state that does not match the initiating browser's pending authorization
- **THEN** the system rejects it and creates or updates no source

#### Scenario: Replayed callback
- **WHEN** a previously consumed authorization callback is submitted again
- **THEN** the system rejects it without exchanging another authorization code

### Requirement: Successful authorization and reconnection
After valid authorization, the system SHALL exchange the authorization code server-side, persist a usable connection, and return to Settings with explicit success feedback. Reconnection SHALL retain the existing source identity and name. Provider tokens SHALL NOT be returned to the browser.

#### Scenario: Connect an account
- **WHEN** the user completes a valid Google authorization
- **THEN** a named Google connection is persisted and its calendars become available in the app

#### Scenario: Reconnect an existing account
- **WHEN** the user completes authorization for an existing connection
- **THEN** its source identity and name remain unchanged and it uses the new credentials

### Requirement: Refresh credential lifecycle
The system SHALL request offline access and persist usable refresh credentials server-side. Token refresh SHALL durably retain newly issued refresh credentials without erasing existing ones when Google omits a replacement. An unusable grant SHALL require reconnection rather than silently appearing connected.

#### Scenario: Refresh without a replacement refresh token
- **WHEN** Google refreshes an access token without returning a new refresh token
- **THEN** the existing refresh token remains stored and the connection remains usable

#### Scenario: Missing offline credentials for a new connection
- **WHEN** authorization for a new connection does not provide usable offline credentials
- **THEN** the system reports that reconnection or renewed consent is required rather than reporting a usable connection

#### Scenario: Revoked grant
- **WHEN** Google rejects a stored grant as revoked or invalid
- **THEN** the app reports that the affected connection requires reconnection

### Requirement: Authorization failures and cancellation
Cancellation, token exchange failures, and credential persistence failures SHALL report a safe error on return to the app and SHALL NOT replace a previously working connection or leave a partially saved new connection.

#### Scenario: Cancel authorization
- **WHEN** the user declines Google's authorization request
- **THEN** Settings reports cancellation and existing connections remain unchanged

#### Scenario: Credential persistence fails
- **WHEN** authorization succeeds but storing the connection fails
- **THEN** Settings reports the save failure without claiming the account is connected
