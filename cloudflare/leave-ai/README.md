# LabCheckIn leave classification Worker

This Worker implements `POST /classify-leave`. Expo calls it as soon as Firestore confirms a leave submission. The student who submitted the leave can also request classification with an active class membership. The currently assigned Asprak can request it from leave review. Both callers send a Firebase ID token and the identifiers `{ sessionId, studentId }`. [Mobile AI contract](../../docs/ai-api-contract.md)

When external classification is enabled, the Worker reads the saved leave reason, claims the request in Firestore, and returns `aiStatus: "processing"` while it runs classification with `waitUntil`. It calls the configured `/chat/completions` provider and writes the result to the participation record's `ai` field for Expo to display. With missing or invalid provider configuration, a new classification returns HTTP 503 before claiming an attempt. Leave submission and manual review remain available. [Cloudflare Worker context](https://developers.cloudflare.com/workers/runtime-apis/context/)

## Secrets and configuration

1. Set `LABCHECKIN_API_ORIGIN` to the trusted HTTPS Express API origin (without a route). The Worker calls `/api/v1/auth/me` to reject revoked sessions and disabled accounts. Set `FIREBASE_PROJECT_ID` in `wrangler.jsonc` to the Firebase project ID. Add the production web origin to `ALLOWED_ORIGINS`. Mobile requests may omit `Origin`. Firebase authentication and authorization apply to both clients.
2. Create a dedicated Google service account and grant the Firestore data access role it needs, typically `Cloud Datastore User`. Enable the Firestore API for the project and create its JSON key. The Worker restricts its own writes to `ai` and `updatedAt` because Firestore IAM grants access above the field level.
3. From this directory, add secrets interactively:

   ```powershell
   npx wrangler secret put AI_API_KEY
   npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
   ```

   For `FIREBASE_SERVICE_ACCOUNT_JSON`, paste the entire service-account JSON when Wrangler prompts. Store both credentials in Cloudflare's secret store. Set `AI_PROVIDER_MODE=live` only after the institution approves the provider, model, and handling of student leave reasons, including retention. Set `AI_BASE_URL` to that provider's HTTPS API base URL, including any path prefix and omitting the `/chat/completions` suffix, credentials, query string, and fragment. Set `AI_MODEL` to the approved model ID. Requests to the provider reject redirects.
4. Install Worker tooling and preview/deploy:

   ```powershell
   npm install
   npm run typecheck
   npm run dev
   npm run deploy
   ```

   The local preview is only for development. Team members use the deployed `https://...workers.dev` URL.
5. Set the app's `EXPO_PUBLIC_LEAVE_AI_API_URL` to the Worker origin, for example `https://labcheckin-leave-ai.<account>.workers.dev`. The app appends `/classify-leave` itself. Rebuild/restart Expo so the public URL is bundled.

## Security notes

- Firebase ID tokens are verified against Google's Firebase Secure Token signing keys and checked for project audience, issuer, and expiry.
- The Worker verifies the caller's Firestore role, the student's ownership and active membership or the Asprak's current class assignment, and the matching saved leave and session. It reads the reason from Firestore.
- AI classification remains advisory. Firestore update preconditions protect the claim and AI result during concurrent requests. The human decision stays on its existing review path.
- Each leave permits up to three claims. An active claim lasts 60 seconds. A failed claim can be retried at least 30 seconds after it started. The user can initiate classification from the detail screen if the initial request did not reach Cloudflare.
