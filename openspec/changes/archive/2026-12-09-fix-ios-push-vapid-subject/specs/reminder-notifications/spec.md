# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
