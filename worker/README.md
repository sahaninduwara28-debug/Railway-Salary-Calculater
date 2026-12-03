# Salary Pro Admin Worker

This Worker is an isolated backend prototype for the Admin PWA. It keeps Firebase Authentication and Firestore, but replaces Firebase callable Functions for the two admin read endpoints.

## Endpoints
- `GET /admin/users?cursor=<document-id>` — lists up to 100 users with verified cloud consent.
- `POST /admin/user` with `{"uid":"..." }` — reads a single consent-verified backup.

Both endpoints require a Firebase ID token in `Authorization: Bearer <idToken>`. The Worker validates it with Firebase Identity Toolkit and enforces the configured Admin UID. Firestore access uses a service-account OAuth token generated server-side. Never expose the service-account JSON or private key to the browser.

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
- The current prototype intentionally implements only the Admin PWA list/read endpoints. OTP delivery and Google Calendar token broker are not migrated.
- Review Firestore REST query behavior, document field shapes, encryption compatibility, CORS origins, and Cloudflare Free CPU limits before production.
- This Worker does not change Firestore Rules, Firebase billing, the main branch, or the existing Admin PWA branch.
