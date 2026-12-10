# Proposal

## Why

Devices currently receive reminders from every enabled calendar. Users need to silence selected calendars on one device without hiding entries, editing provider alarms, or affecting other devices.

## What Changes

- Add a Choose calendars dropdown to Settings > Reminders with push notifications checked on by default for each calendar, scoped to this device.
- Persist muted calendar choices in browser preferences and device registrations so filtering works while the app is closed and survives restarts.
- Keep other calendars, devices, stored reminders, calendar visibility, and test notifications unchanged; surface synchronization failures with a retry action.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `calendar-settings`: Select muted calendars in Reminders and persist device-specific choices.
- `reminder-notifications`: Exclude a device's muted calendars during reminder delivery.

## Impact

Browser preferences, Reminders settings, notification registration payloads and storage, reminder worker, related tests, and user/API documentation. No new dependencies.
