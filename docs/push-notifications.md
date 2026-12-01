# Push notifications API handoff

The Expo app uses LabCheckIn Express for device registration, leave decisions, session opening and schedule edits, and payments. Express verifies Firebase ID tokens on authenticated app requests and queues notification jobs with the associated Firestore writes. Its worker submits pushes to the Expo Push Service. [Firebase ID token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens) · [Expo push notifications overview](https://docs.expo.dev/push-notifications/overview/)

## Request contract

Requests use `Content-Type: application/json`. Registration, legacy deletion, and leave decisions use `Authorization: Bearer <Firebase ID token>` and retry `401` once with a force-refreshed token. Detachment uses its own scoped credential in the request body. [Firebase User.getIdToken](https://firebase.google.com/docs/reference/js/auth.user#getidtoken)

| Method and route | JSON body sent by the app | Success |
| --- | --- | --- |
| `POST /api/device-tokens` | `{"installationId":"<id>","expoPushToken":"ExponentPushToken[...]","detachKey":"<scoped key>"}` | `204`, empty |
| `POST /api/device-tokens/detach` | `{"installationId":"<id>","detachKey":"<scoped key>"}` | `204`, empty, including an already detached registration |
| `DELETE /api/device-tokens` | `{"installationId":"<id>"}` | `204`, empty, for legacy bearer-only registrations |
| `POST /api/leave/:leaveId/approve` | `{"reviewNote":null}` or an optional trimmed note up to 500 characters | `200`, decision and a queued job |
| `POST /api/leave/:leaveId/reject` | `{"reviewNote":"<trimmed reason, 5–500 characters>"}` | `200`, decision and a queued job |

The app persists a 32-character hex installation ID across restarts and account switches. Each sign-in attachment generates a separate random detachment key stored in Expo SecureStore. The API scopes that key to the matching lease and transfers ownership of existing registrations for the same installation or Expo token when a different account registers. A lease lasts seven days and the app renews after six days while in use. [Expo SecureStore SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/)

`leaveId` is `encodeURIComponent(JSON.stringify([sessionId, studentId]))`. Both IDs are required because Firestore stores each student's leave under `sessions/{sessionId}/participations/{studentId}`. The API returns the following response shape.

```json
{
  "ok": true,
  "data": {
    "sessionId": "session-id",
    "studentId": "student-uid",
    "status": "rejected",
    "reviewedBy": "assistant-uid",
    "reviewNote": "Bukti belum lengkap.",
    "notification": { "status": "queued", "jobId": "<job ID>" }
  }
}
```

The decision transaction writes `status`, `reviewedBy`, `reviewNote`, `reviewedAt`, and `updatedAt` and queues the notification. The app's existing Firestore listeners read the canonical timestamps and decision data for both the assistant and student views. The decision response reports a committed job. Delivery proceeds asynchronously.

The mobile app maps `400` to input validation, `401` to sign-in required, `403` to insufficient permission, `404` to missing leave, and `409` to a leave that can no longer be decided. Transport failures, `429`, and `5xx` allow a user retry. After an ambiguous response, the listener can reconcile a decision already committed by the API. The server's pending-status check prevents a second decision or job.

## Release coordination

- The app, API, worker, and Firestore rules must use the same Firebase project. Before rolling out a client that relies on these operations, verify that the compatible Express routes and worker are available. Older clients may still depend on direct writes removed by the current rules. The checked-in rules permit valid student leave creation and participation reads. Attendance writes, leave decisions and notification data use trusted writers. [Firestore rules structure](https://firebase.google.com/docs/firestore/security/rules-structure)
- Existing token documents with `uid` and `token` use the legacy schema. Delivery through the worker begins after an installation registers through the API. Plan legacy record cleanup or retention on the server.
- Deploy Express support for keyed registration and detachment before distributing this client. Rebuild the native development client to include SecureStore.
- Logout waits for the current registration request and persists the keyed detachment in a local queue before signing out. The app retries on launch, foreground resume, and periodically while active, clearing each entry after confirmation. For a registration that has never successfully adopted the lease, the app also attempts legacy authenticated deletion before sign-out. A timed-out request can still register late if Express handles detachment first. Without renewal, the seven-day lease bounds that window. Expo pushes already accepted by the gateway can still arrive.
- The current Express leave sender uses generic English copy. The authenticated leave detail displays the saved review note. Changes to push wording or lock-screen content need a product decision. [Expo incoming notifications](https://docs.expo.dev/push-notifications/receiving-notifications/)
- If the Expo web app uses a different origin, allow that origin and the `Authorization` and `Content-Type` headers for the leave POST routes and their CORS preflight.

## Events, routing and delivery

The checked-in Express source commits one outbox event with each opening or effective schedule edit. Its worker pages eligible students from the roster as of that commit and creates deterministic per-recipient jobs. The response's `queuedJobs` counts committed session events. The worker then resolves device registrations, submits pushes, and tracks Expo tickets and provider receipts. Device receipt and display remain unverified. [Expo push tickets and receipts](https://docs.expo.dev/push-notifications/sending-notifications/)

All three event families carry uppercase `data.eventType`, `data.sessionId`, and `data.timestamp` in Unix milliseconds.

| Events | Extra routing fields | Mobile behavior |
| --- | --- | --- |
| `SESSION_OPENED`, `SCHEDULE_CHANGED` | `classId` | An in-app tap opens the session detail for an eligible signed-in role. Cold-start recovery awaits a recipient binding in the push payload. |
| `LEAVE_APPROVED`, `LEAVE_REJECTED` | `leaveId`, the hex SHA-256 digest of the participation path | A tap opens the signed-in student's leave detail after auth recovery, navigation readiness, and a recipient match. This opaque ID differs from the encoded review route argument. |
| `FINE_CREATED`, `PAYMENT_SUCCEEDED`, `PAYMENT_FAILED` | `fineId` and, for payment results, `orderId` | The app checks the fine ID against the signed-in student, then opens fines or payment history. A tap does not report settlement status. |

### Session cold-start handoff

Proposed additive Express field for session alerts only, pending implementation and contract confirmation. Send `recipientKey` as the lowercase SHA-256 hex digest of UTF-8 `JSON.stringify([eventType, sessionId, timestamp, recipientUid])` using the existing job recipient UID. Preserve all current fields. This scope ties the new value to an event and recipient without adding the raw UID to the message. Expo can recompute the value after Firebase restores a student account. Firestore authorization still governs the destination data. Release the additive server payload before enabling Expo recovery. Older clients can ignore the field. Older pending session alerts without it retain the existing in-app behavior.

## Expo configuration

Set the existing `EXPO_PUBLIC_LABCHECKIN_API_URL` to the API origin in local development and EAS. Production requires HTTPS. Use the EAS project configured in `app.json` and configure FCM and APNs credentials for the target applications. Ship a native build that includes SDK 58's `expo-crypto` module. Keep Firebase Admin credentials and any Expo push access token in the API environment. [Expo environment variables](https://docs.expo.dev/guides/environment-variables/) · [Expo push setup](https://docs.expo.dev/push-notifications/push-notifications-setup/) · [Expo SDK 58 Crypto](https://docs.expo.dev/versions/v58.0.0/sdk/crypto/)
