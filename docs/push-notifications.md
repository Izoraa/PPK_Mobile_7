# Push notifications API handoff

The Expo app uses LabCheckIn Express for device registration, leave decisions, session opening and schedule edits, and payments. Express verifies the Firebase ID token on app requests and queues notification jobs with the associated Firestore writes. Its worker submits pushes to the Expo Push Service. [Firebase ID token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens) · [Expo push notifications overview](https://docs.expo.dev/push-notifications/overview/)

## Request contract

Every request uses `Authorization: Bearer <Firebase ID token>` and `Content-Type: application/json`. The app retries a `401` once with a force-refreshed token. Keep authentication ahead of all mutations so this retry is safe. [Firebase User.getIdToken](https://firebase.google.com/docs/reference/js/auth.user#getidtoken)

| Method and route | JSON body sent by the app | Success |
| --- | --- | --- |
| `POST /api/device-tokens` | `{"installationId":"<id>","expoPushToken":"ExponentPushToken[...]"}` | `204`, empty |
| `DELETE /api/device-tokens` | `{"installationId":"<id>"}` | `204`, empty, including repeated deletion |
| `POST /api/leave/:leaveId/approve` | `{"reviewNote":null}` or an optional trimmed note up to 500 characters | `200`, decision and a queued job |
| `POST /api/leave/:leaveId/reject` | `{"reviewNote":"<trimmed reason, 5–500 characters>"}` | `200`, decision and a queued job |

The app persists a 32-character hex installation ID generated from 16 random bytes. The same installation ID is used across restarts and account switches. The API scopes deletion to the caller and installation. It transfers ownership of existing registrations for the same installation or Expo token when a different account registers.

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
- Logout waits for the current registration request, attempts installation deletion while authenticated, and then signs out. If a request times out, the server may already have accepted it. Failed deletion can leave a stale registration, and a late registration from a timed-out request can race deletion. A backend expiry or ordering mechanism would be needed to close those cases. A later successful registration for the installation transfers its ownership.
- The current Express leave sender uses generic English copy. The authenticated leave detail displays the saved review note. Changes to push wording or lock-screen content need a product decision. [Expo incoming notifications](https://docs.expo.dev/push-notifications/receiving-notifications/)
- If the Expo web app uses a different origin, allow that origin and the `Authorization` and `Content-Type` headers for the leave POST routes and their CORS preflight.

## Events, routing and delivery

The checked-in Express code queues `SESSION_OPENED` on opening and `SCHEDULE_CHANGED` on effective schedule edits. It captures eligible students in the session transaction. The worker resolves those students' device registrations, submits the pushes, then tracks tickets and provider receipts. Device receipt and display remain unverified. [Expo push tickets and receipts](https://docs.expo.dev/push-notifications/sending-notifications/)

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
