# Design

## Context

See proposal.md for motivation. Relevant current state:

- `createVapidKeyRepository` in `src/lib/server/push/keys.ts` returns `VAPID_SUBJECT` or `mailto:admin@zkoyomi.invalid` as the subject. When keys are generated the subject is written into `data/push-keys.json`, and later loads return the stored subject verbatim, so a deployment that generated keys before setting `VAPID_SUBJECT` keeps signing with the placeholder; only the environment-key path re-reads `VAPID_SUBJECT`.
- `createWebPushTransport` in `src/lib/server/push/transport.ts` passes that subject as `vapidDetails.subject` to `web-push`, which places it in the JWT `sub` claim. On failure it keeps only `error.statusCode` and discards the response body, so `Push service responded with 403` is all the log and the test-notification toast ever show.
- Apple's web push service (`web.push.apple.com`) answers `403 {"reason":"BadJwtToken"}` when `sub` is not a resolvable `mailto:` address or HTTPS URL (placeholder, `localhost`, or reserved domains such as `.invalid`); `web-push` 3.6.7 itself warns about `localhost` subjects for this reason. Google FCM and Mozilla autopush do not validate the subject, which is why only Apple devices are affected. Apple also uses 403 (`VapidPkHashMismatch`) when a subscription was created with a different public key; neither case is an expired subscription.
- `appOrigin()` in `src/lib/server/settings-origin.ts` already yields the validated public `ORIGIN`, which must be HTTPS in production and is required for push registration.

## Goals / Non-Goals

**Goals:**

- Make deliveries to Apple devices succeed on a default configuration, without a new required setting.
- Keep existing keys and device registrations valid across the upgrade.
- Make the push service's reason visible in logs and in the test-notification error so the next failure is diagnosable.

**Non-Goals:**

- No change to key generation, storage format, or the `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` override.
- No automatic removal of registrations on 403; the status is ambiguous and Apple's reason strings are not a stable contract.
- No change to the client registration flow or the Settings UI beyond the error text it already displays.

## Decisions

### Subject resolution

Resolve the subject at load time in this order: `VAPID_SUBJECT` when set; otherwise the app origin when it is an `https:` URL (`appOrigin()` wrapped so a missing or invalid `ORIGIN` does not throw here); otherwise the existing placeholder, accompanied by a one-time `warn` log that Apple's push service will reject it until `VAPID_SUBJECT` or an HTTPS `ORIGIN` is configured. An HTTPS origin is a valid VAPID subject per RFC 8292 and is what Apple expects when no contact address is given. Alternative: derive a `mailto:` from the origin's hostname (`mailto:admin@<host>`) — rejected because it fabricates an address the operator may not own; the origin is always true.

### Stored subject is no longer authoritative

`load()` returns the resolved subject for both the environment-key and file-key paths and ignores the `subject` field of `push-keys.json`; `validateKeys` continues to accept the field so existing files parse, and generated files stop writing it. The subject is not part of the key material, so changing it does not invalidate subscriptions, and resolving it on every send means a configuration change takes effect on restart without touching the data directory. Alternative: migrate the file in place — rejected as unnecessary once the field is ignored.

### Reason in delivery errors

Extend `PushDeliveryError` with an optional `reason: string | null` taken from `WebPushError.body`: parse it as JSON and keep a short `reason` string when present, otherwise keep the trimmed body if it is a single short line, otherwise `null`. The message becomes `Push service responded with 403 (BadJwtToken)`; `describeError` already forwards the message to the log line, and `sendTestNotification` already relays the message in its 502 response, so no new plumbing is needed. Endpoints and keys are not part of the body and stay out of the log; existing log fields (`host`) are unchanged.

### Documentation

`docs/self-hosting.md` states that reminders sign with `VAPID_SUBJECT` if set and otherwise with the HTTPS `ORIGIN`, that Apple devices require a real address or URL, and that a 403 with `BadJwtToken` in the log means the subject is still a placeholder.

## Risks / Trade-offs

- Operators running behind an HTTP origin in production are already blocked from registering devices, so the placeholder fallback is effectively development-only.
- If Apple also rejects a particular operator's `VAPID_SUBJECT`, the reason now appears in the log and in the test-notification error, which is the fastest path to the fix.

## Verification

- Unit tests for the key repository cover: subject from `VAPID_SUBJECT`; subject from an HTTPS `ORIGIN` with no `VAPID_SUBJECT`; a stored file with the old placeholder subject loading with the resolved subject and unchanged keys; the placeholder when neither is configured.
- A transport test with a stubbed `web-push` asserts that a `WebPushError` with status 403 and body `{"reason":"BadJwtToken"}` becomes `Push service responded with 403 (BadJwtToken)` with `expired === false`, and that a 410 still reports `expired`.
- Manual: on the affected iPhone, send a test notification from Settings after restarting with the change and confirm the log shows `Sent test notification` for `web.push.apple.com`.
