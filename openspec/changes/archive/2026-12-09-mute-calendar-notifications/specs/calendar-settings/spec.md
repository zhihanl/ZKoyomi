## ADDED Requirements

### Requirement: Device calendar mute controls

Settings > Reminders SHALL offer a Choose calendars dropdown with per-calendar notification checkboxes identified by name and source. Checked SHALL mean enabled, the default for all calendars including new calendars. Choices SHALL persist per browser across reloads and notification disable/re-enable. Muting SHALL NOT change visibility, provider reminders, or other devices.

#### Scenario: Mute and restore a calendar

- **WHEN** a user mutes a calendar, reloads, and opens Reminders
- **THEN** the calendar remains unchecked on this device and its entries remain visible
- **AND** unmuting it persists the restored selection

#### Scenario: Configure before registration

- **WHEN** a user selects muted calendars before enabling notifications or disables and re-enables notifications
- **THEN** the next device registration includes the saved muted calendar choices

#### Scenario: Invalid saved selection

- **WHEN** saved muted calendar choices are not an array of nonempty calendar IDs
- **THEN** a preference error is shown instead of silently accepting the invalid selection

### Requirement: Mute synchronization feedback

Changing muted calendars on a registered device SHALL update its server registration and prevent overlapping mute edits while saving. A failed synchronization SHALL visibly explain that the choices could not be applied on the server and offer a retry action.

#### Scenario: Registration update fails

- **WHEN** the server rejects an updated mute selection
- **THEN** the settings show the failure and let the user retry the saved selection

#### Scenario: Retry succeeds

- **WHEN** the user retries and the server accepts the saved selection
- **THEN** the error clears and future deliveries use that selection
