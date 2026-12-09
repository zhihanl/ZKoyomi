# Proposal

## Why

Reminder notifications never arrive on an iPhone or iPad even after ZKoyomi is added to the Home Screen, notifications are enabled, and permission is granted; the server log only says `Push service responded with 403`. Apple's push service rejects every delivery whose VAPID JWT `sub` claim is not a real `mailto:` address or HTTPS URL, and ZKoyomi signs with the placeholder `mailto:admin@zkoyomi.invalid` unless the operator happens to set `VAPID_SUBJECT`. Google and Mozilla accept the placeholder, so the same setup works on Android and desktop and the bare status code gives no hint of the cause.

## What Changes

- Reminder notifications identify the server to push services with the configured `VAPID_SUBJECT` or, when it is not set, the app's HTTPS `ORIGIN`, so iOS and iPadOS devices receive reminders and test notifications without extra configuration; the placeholder is used only when neither is available, and the server warns that Apple devices will reject it.
- An existing `data/push-keys.json` keeps its keys and registered devices but no longer pins the placeholder subject: the subject is resolved from the configuration on every send.
- Push delivery failures are logged, and a failed test notification is reported, with the push service's stated reason (for example `403 BadJwtToken`) in addition to the status code, without exposing registration secrets.
- `docs/self-hosting.md` describes the subject default and when `VAPID_SUBJECT` is still worth setting.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reminder-notifications`: the server identifies itself to push services with an operator-configured or origin-derived subject that Apple accepts, and delivery failures carry the push service's reason.

## Impact

- `src/lib/server/push/keys.ts`: subject resolution from `VAPID_SUBJECT`, then the HTTPS `ORIGIN`, then the placeholder with a warning; the persisted file's `subject` field is tolerated but no longer authoritative.
- `src/lib/server/push/transport.ts` and `src/lib/server/push/index.ts`: `PushDeliveryError` carries the push service's short reason and includes it in the message surfaced to logs and the test-notification response.
- `tests/unit/server/push-repositories.test.ts` and a transport test for the error message; `docs/self-hosting.md` where it describes `VAPID_SUBJECT`.
- Existing registrations stay valid: only the JWT subject changes, not the signing keys, so no device needs to re-enable notifications.
