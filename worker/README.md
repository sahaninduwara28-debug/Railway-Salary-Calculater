# Salary Pro Admin Worker

This Cloudflare Worker provides an Admin PWA API and a separate opt-in Developer Diagnostics channel. Firebase Authentication is verified using Google's rotating RS256 signing keys, while Firestore access uses a server-side service-account OAuth token.

## Endpoints

User-authenticated endpoints (Firebase ID token; per-user UID is taken from the verified token):
- `POST /diagnostics/consent` with `{"accepted":true|false}` — stores a separate diagnostics consent record. Disabled until the user explicitly accepts.
- `POST /diagnostics/events` with `{"events":[...]}` — accepts up to 20 allow-listed diagnostic events only when that same UID has active diagnostics consent.

Admin-only endpoints (Firebase ID token for the allow-listed Admin UID):
- `GET /admin/users?cursor=<document-id>` — lists up to 100 users with verified Cloud Sync consent.
- `POST /admin/user` with `{"uid":"..." }` — reads a single Cloud Sync consent-verified backup.
- `GET /admin/diagnostics?limit=50&uid=<optional-uid>` — reads sanitized diagnostics events and records an Admin audit entry.

Diagnostics consent is independent from the existing Cloud Sync consent. The app stores a capped local queue, but uploads only after a user separately opts in. The server re-checks consent on every upload. Only error type/name/code, a short sanitized message, app version, platform, language, online state and timestamps are stored. Stack traces, salary/attendance/leave values, NIC, phone, profile details, tokens and raw URLs are not accepted or returned. Users can revoke consent; revocation blocks future uploads.

All routes require a Firebase ID token in `Authorization: Bearer <idToken>`. User diagnostics routes derive the UID from the verified token and cannot submit events for another account. Admin routes additionally enforce the single allow-listed Admin UID. Firestore access uses a service-account OAuth token generated server-side. Never expose the service-account JSON or private key to the browser.

## Required Worker secrets
Set with `wrangler secret put` (do not commit values):
- `FIREBASE_SERVICE_ACCOUNT_JSON` — service account JSON with least-privilege Firestore access
- `VAULT_RECOVERY_PRIVATE_KEY` — PEM PKCS#8 RSA private key matching the public key used to wrap backup data keys

Firebase Admin ID tokens are now verified locally with RS256 using Google's rotating Firebase signing-key set. The Worker checks the signature, project audience, issuer, expiry, issue time, auth time, and the allow-listed Admin UID. The public JWKS is cached according to its Cache-Control max-age; `FIREBASE_API_KEY` is no longer required for this verification flow. An existing Cloudflare secret with that name may remain unused until you choose to remove it.

## Worker variables
- `FIREBASE_PROJECT_ID` = `railway-salary-calculato-1fd86`
- `ADMIN_ALLOWED_ORIGINS` = exact comma-separated trusted origins, e.g. `https://sahaninduwara28-debug.github.io,https://salarypro-admin-<your-host>.web.app`

## Important safety notes
- Do not deploy until the service account has only the Firestore permissions needed and the RSA private key is verified to match the app's configured public key.
- Diagnostics data is stored separately from the `users` backup documents and is not part of Cloud Sync. It remains off until each user opts in. Revocation blocks later uploads; already received diagnostics are retained until a separate deletion process is implemented.
- Diagnostics events are capped at 20 per request and contain only allow-listed error metadata. The app keeps at most 300 local events; the server returns at most 100 per Admin request.
- The Worker permits only exact configured web origins plus exact Capacitor localhost origins; do not replace this with a wildcard.
- OTP delivery and Google Calendar token broker are not migrated.
- Review Firestore REST query behavior, document field shapes, encryption compatibility, CORS origins, and Cloudflare Free CPU limits before production.
- This Worker does not change Firestore Rules, Firebase billing, the main branch, or the existing Admin PWA branch.
