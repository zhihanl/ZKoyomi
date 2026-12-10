## ADDED Requirements

### Requirement: Device calendar exclusions

The system SHALL durably store each device's muted calendar IDs and exclude those calendars' event and task reminders from delivery to that device, including while the app is closed. Other devices and calendars SHALL remain unaffected. Omitted exclusions SHALL mean none; malformed exclusions SHALL be rejected. Muting SHALL NOT suppress test notifications.

#### Scenario: Two devices with different choices

- **WHEN** a reminder is due on a calendar muted on one registered device but not another
- **THEN** only the unmuted device receives it
- **AND** both devices still receive reminders from other unmuted calendars

#### Scenario: Muting after provider data is loaded

- **WHEN** a calendar is muted after its items were loaded but before their trigger time
- **THEN** the next scan excludes its reminders for that device without waiting for a provider refresh

#### Scenario: Restart with muted calendars

- **WHEN** the server restarts with a registration containing muted calendar IDs
- **THEN** reminders from those calendars remain excluded for that device

#### Scenario: Unmute a calendar

- **WHEN** a device unmutes a calendar after muted reminders were skipped by a scan
- **THEN** future triggers resume without replaying the skipped reminders

#### Scenario: Legacy registration

- **WHEN** a registration payload or stored registration has no muted calendar IDs
- **THEN** it continues receiving reminders from all enabled calendars

#### Scenario: Invalid exclusions

- **WHEN** a registration provides exclusions other than an array of nonempty string IDs
- **THEN** it is rejected with a validation error

#### Scenario: Test notification remains available

- **WHEN** a registered device requests a test notification while all calendars are muted
- **THEN** the sample notification is delivered to that device
