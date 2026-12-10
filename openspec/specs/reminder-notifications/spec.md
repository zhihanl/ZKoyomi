# reminder-notifications Specification

## Purpose

Delivers event and task reminders as push notifications to devices that opted in, including while ZKoyomi is closed, with reliable timing and no duplicate alerts.

## Requirements

### Requirement: Device notification registration
The system SHALL let a browser or installed app register for reminder notifications after the user grants notification permission, and SHALL let it unregister. Registrations SHALL be stored durably on the server with the device's current time zone and all-day reminder time and SHALL survive server restarts. Registration SHALL require the app to be served from a secure origin.

#### Scenario: Register a device
- **WHEN** the user enables reminder notifications and grants permission
- **THEN** the device is registered on the server and reported as enabled on that device

#### Scenario: Unregister a device
- **WHEN** the user disables reminder notifications on a registered device
- **THEN** the server removes that registration and no further notifications reach that device

#### Scenario: Permission denied
- **WHEN** the user denies notification permission
- **THEN** no registration is created and the setting explains that permission is blocked

#### Scenario: Registration survives restart
- **WHEN** the server restarts after a device was registered
- **THEN** reminders continue to be delivered to that device without re-enabling

### Requirement: Reminder trigger computation
The system SHALL compute a trigger time for every popup reminder on an event or task in an enabled calendar by subtracting the reminder offset from the entry's anchor time: the start for events and for tasks that have a start, and the due time for tasks without a start. Each recurring occurrence SHALL produce its own trigger. All-day triggers SHALL be the device's registered all-day reminder time (8:00 AM unless changed), in the device's time zone, on the anchor date minus the whole days in the offset.

#### Scenario: Timed event reminder
- **WHEN** an event starting at 14:00 has a 30 minutes before reminder
- **THEN** its trigger time is 13:30 on the same day

#### Scenario: All-day event reminder across devices
- **WHEN** an all-day event has a 1 day before reminder and devices are registered in different time zones with different all-day reminder times
- **THEN** each device is notified at its own all-day reminder time on the preceding day in its own time zone

#### Scenario: Sub-day reminder on an all-day entry
- **WHEN** an all-day task has a 30 minutes before reminder
- **THEN** each device is notified at its all-day reminder time on the task's start date, or its due date when it has no start

#### Scenario: Task start time
- **WHEN** a task starting at 9:00 and due at 10:00 has a 30 minutes before reminder
- **THEN** the trigger is 8:30, computed from the start

#### Scenario: Task due time
- **WHEN** a task with only a due time of 17:00 has a 30 minutes before reminder
- **THEN** the trigger is 16:30, computed from the due time

#### Scenario: Legacy due-relative alarm
- **WHEN** a task starting at 9:00 and due at 10:00 carries an alarm written relative to the due time
- **THEN** it notifies at its original instant if that instant is not after 9:00, and otherwise produces no notification and is left unchanged

#### Scenario: Recurring entry
- **WHEN** a weekly event has a reminder
- **THEN** each upcoming occurrence produces its own notification

#### Scenario: Excluded entries
- **WHEN** a task is completed or cancelled, a calendar is disabled app-wide, or a reminder uses a non-popup method
- **THEN** no notification is produced for it

### Requirement: Notification delivery
The system SHALL send a notification to every registered device when a trigger time is reached, within one minute of the trigger, including when no ZKoyomi page is open. The notification SHALL show the entry title, its scheduled time relative to the device time zone, and the calendar name. Activating the notification SHALL open or focus ZKoyomi showing the entry's date.

#### Scenario: App closed
- **WHEN** a reminder's trigger time passes while no ZKoyomi page is open on a registered device
- **THEN** the device shows the notification

#### Scenario: Open the entry
- **WHEN** the user activates a reminder notification
- **THEN** ZKoyomi opens or is focused on the entry's date

#### Scenario: Entry changed after scheduling
- **WHEN** an entry is moved, its reminder is removed, or it is deleted before its trigger time
- **THEN** the notification follows the latest provider data and is not sent for the old time

### Requirement: Test notification
The system SHALL let a registered device request a sample notification, delivered only to that device, so the user can confirm delivery. A device unknown to the server SHALL be reported as not registered, and a device the push service reports as gone SHALL be unregistered with an explanation.

#### Scenario: Deliver a test notification
- **WHEN** a registered device requests a test notification
- **THEN** that device receives a notification identifying itself as a test and no other device is notified

#### Scenario: Test from an unregistered device
- **WHEN** a device without a server registration requests a test notification
- **THEN** the request fails with an explanation to enable notifications first

### Requirement: Duplicate suppression and catch-up
The system SHALL deliver each trigger at most once per device, including across server restarts and provider refreshes. Triggers missed while the server was unavailable SHALL be delivered only if they are within a short recent grace period; older missed triggers SHALL be skipped.

#### Scenario: Restart between scans
- **WHEN** the server restarts shortly after sending a notification
- **THEN** the same trigger is not sent again

#### Scenario: Long outage
- **WHEN** the server was down for several hours
- **THEN** reminders whose triggers passed outside the grace period are not sent on startup

### Requirement: Registration lifecycle and failures

The system SHALL remove registrations that the push service reports as expired or gone, SHALL keep other registrations when one delivery fails, and SHALL log delivery failures with the push service's status code and stated reason without exposing registration secrets. A failed test notification SHALL report the same status and reason to the user.

#### Scenario: Expired registration

- **WHEN** the push service reports a registration as gone
- **THEN** the registration is deleted and other devices continue to receive notifications

#### Scenario: Transient delivery failure

- **WHEN** a delivery to one device fails temporarily
- **THEN** other devices still receive the notification and the registration is retained

#### Scenario: Rejected delivery with a reason

- **WHEN** the push service rejects a delivery with a status such as 403 and a reason in its response
- **THEN** the log line and, for a test notification, the error shown in Settings include both the status and the reason, the registration is retained, and no endpoint or key appears in the log

### Requirement: Push service identification

The system SHALL identify itself to push services with a VAPID subject that is a real contact: the operator-configured `VAPID_SUBJECT` when set, otherwise the app's HTTPS origin. The subject SHALL be resolved from the current configuration on every delivery rather than from the stored signing keys, so changing it SHALL NOT invalidate registered devices. When neither a subject nor an HTTPS origin is configured the system SHALL log a warning that Apple devices will reject deliveries.

#### Scenario: Default subject on iOS

- **WHEN** no `VAPID_SUBJECT` is configured and the app is served from an HTTPS origin
- **THEN** reminders and test notifications are delivered to an iPhone or iPad registered from the Home Screen app, signed with that origin as the subject

#### Scenario: Configured subject

- **WHEN** `VAPID_SUBJECT` is set to a `mailto:` address or HTTPS URL
- **THEN** deliveries are signed with that subject regardless of what an earlier `push-keys.json` recorded

#### Scenario: Existing keys from an earlier version

- **WHEN** the server starts with a `push-keys.json` that records the placeholder subject
- **THEN** the signing keys and registered devices are kept and deliveries use the configured or origin-derived subject without devices re-enabling notifications

#### Scenario: No usable subject

- **WHEN** neither `VAPID_SUBJECT` nor an HTTPS origin is configured
- **THEN** the server logs a warning naming the settings to configure and still delivers to push services that accept a placeholder subject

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
