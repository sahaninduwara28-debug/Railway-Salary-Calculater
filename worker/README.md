# Salary Pro Admin Worker

This Cloudflare Worker provides the Salary Pro Admin API and a separate opt-in Developer Diagnostics channel. Firebase ID tokens are verified with Google's rotating RS256 public JWK set. Firestore access uses a server-side service-account OAuth token; no service-account key is exposed to the browser.

## User-authenticated diagnostics endpoints

All user routes derive the UID from the verified Firebase ID token. The client cannot choose or override the UID.

- `POST /diagnostics/consent` with `{"accepted":true}` or `{"accepted":false}` stores or revokes a separate diagnostics consent record.
- `POST /diagnostics/events` with `{"events":[...]}` accepts batches of up to 20 allow-listed events only while the same UID has active consent.

Diagnostics consent is separate from the existing `salarypro-cloud-consent-v1` Cloud Sync consent and is OFF by default. Every upload re-checks the server-side consent record. Event storage is separate from `users` backup documents.

Only the following fields are stored/returned: account UID, event ID/type, error name/code, short sanitized message, app version, platform, language, online state, occurred time and received time. Stack traces are never sent. The app and Worker redact common email, phone/NIC-like number, amount, token and URL-query patterns from messages. Salary, attendance, leave, OT, paysheet and profile records are not attached as fields. Automatic text redaction cannot guarantee every unusual personal detail in a free-text message is removed; users are told not to include personal data in error messages. The Worker sanitizes messages again before storage and before returning them.

The app keeps a local queue of up to 300 events and the Worker retains at most the latest 300 remote events per account. It uploads only after the user explicitly enables remote diagnostics sharing. Turning sharing off immediately blocks new uploads on the device and sends a server-side revoke; an offline revoke is retried when the account reconnects. Revoking does not automatically erase reports already received by the developer.

## Admin-only endpoints

These routes require the allow-listed Admin UID and every diagnostics read writes an `adminVaultAudit` record.

- `GET /admin/users?cursor=<document-id>` — lists up to 100 users with verified Cloud Sync consent.
- `POST /admin/user` with `{"uid":"..." }` — reads one Cloud Sync consent-verified user backup.
- `GET /admin/diagnostics?limit=50&uid=<optional-uid>` — reads up to 100 sanitized diagnostic events, optionally filtered by account UID.

## Required Worker secrets

Set with `wrangler secret put`; never commit values:
- `FIREBASE_SERVICE_ACCOUNT_JSON` — service account JSON with only the Firestore permissions required by the Admin and diagnostics collections.
- `VAULT_RECOVERY_PRIVATE_KEY` — PKCS#8 RSA private key matching the app's configured vault recovery public key; needed only for encrypted backup reads.

Firebase ID tokens are checked for RS256 signature, project audience, issuer, expiry, issue time, auth time and UID. Google's public signing keys are cached according to their cache headers.

## Worker variables

- `FIREBASE_PROJECT_ID` = `railway-salary-calculato-1fd86`
- `ADMIN_ALLOWED_ORIGINS` = exact comma-separated trusted web origins, including `https://sahaninduwara28-debug.github.io`.

The Worker additionally permits only exact Capacitor localhost origins for native WebViews. Do not replace this allowlist with a wildcard.

## Operational notes

- No Firebase Cloud Functions or Blaze billing is required for this Worker route design.
- Firestore diagnostics collections are accessed by the server-side service account; client Firestore rules remain closed to these collections.
- The diagnostics API has no public read route. Only the allow-listed Admin UID can read the feed.
- Do not deploy to Production until CI tests pass and Cloudflare Free plan limits/secrets have been checked. This branch does not deploy itself.
