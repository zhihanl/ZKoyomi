# Tasks

## 1. VAPID subject

- [x] 1.1 In `src/lib/server/push/keys.ts`, resolve the subject at load time as `VAPID_SUBJECT`, else the `https:` app origin from `appOrigin()` (catching its errors), else the existing placeholder with a one-time `warn` log naming `VAPID_SUBJECT` and `ORIGIN`; return that subject for both the environment-key and file-key paths, stop writing `subject` to generated files, and keep accepting it in existing ones. Verify with unit tests in `tests/unit/server/push-repositories.test.ts` for: subject from `VAPID_SUBJECT`; subject from an HTTPS `ORIGIN` without `VAPID_SUBJECT`; a pre-written file carrying `mailto:admin@zkoyomi.invalid` that loads with unchanged keys and the resolved subject; and the placeholder when neither is set.

## 2. Delivery error reasons

- [x] 2.1 In `src/lib/server/push/transport.ts`, add an optional `reason` to `PushDeliveryError` extracted from `WebPushError.body` (a JSON `reason` string, or a short single-line body, else `null`) and format the message as `Push service responded with <status> (<reason>)`; keep `expired` limited to 404 and 410. Verify with a unit test that stubs `web-push` so a 403 with body `{"reason":"BadJwtToken"}` produces that message with `expired === false`, a 410 remains `expired`, and a non-`WebPushError` failure keeps `Push delivery failed`.
- [x] 2.2 Confirm in `src/lib/server/push/index.ts` and `src/lib/server/push/worker.ts` that the reason reaches the `Test notification failed` and worker delivery-failure log lines through `describeError` and the 502 test-notification response without adding endpoints or keys to any log field; verify with the existing `tests/unit/server/push-worker.test.ts` and `tests/unit/server/notifications-api.test.ts`, plus a `tests/unit/server/push-test-notification.test.ts` that drives `sendTestNotification` with a stubbed transport and asserts the 502 message and log line carry `403 (BadJwtToken)` and no endpoint or key.

## 3. Documentation

- [x] 3.1 Update `docs/self-hosting.md` where it describes `VAPID_SUBJECT`: the subject defaults to the HTTPS `ORIGIN`, Apple devices reject placeholder subjects, and a logged `403 (BadJwtToken)` means the subject is still a placeholder; verify the text matches the implemented order.

## 4. Verification

- [x] 4.1 Run `just format` on changed files, `just check`, and `just test` for the push repository, transport, worker, and notifications API suites; confirm the only remaining failures also fail on the untouched baseline.
- [x] 4.2 Validate the change with `openspec validate fix-ios-push-vapid-subject --strict`.
