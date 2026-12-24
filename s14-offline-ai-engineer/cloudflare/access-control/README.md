# S14 Online Access Control API

This Worker manages account status, roles, enrolled Android devices, sessions, revocation and signed offline-access leases. It does not store S14 manuals, wiring diagrams, OCR text, maintenance photos or GGUF models.

## Security model
- Each Android phone creates a P-256 signing key in Android Keystore. The private key stays on the phone. MAC address is not an authenticator.
- Every authenticated online request uses a short-lived ES256 token and a device ECDSA proof bound to method, URL, body hash, timestamp and a single-use nonce.
- The Worker rechecks organization, user, device, session and token-version state in D1 for each online privileged request.
- The 72-hour signed offline lease is issued only after successful online authentication of an approved device. Revocation cannot reach a phone that remains offline; lease expiry or reconnection is required.
- First Master Admin bootstrap is protected by a high-entropy one-time Worker secret and the unique D1 bootstrap_state row. The secret is not in source or APK.
- User invitations are one-use, time-limited, and a claimed device remains PENDING until approved.
- Only Master Admin can grant Supervisor role. Supervisors can manage Technician accounts only.
- User disable, role change and device revocation revoke online sessions and increment token versions.
- Rate limits and administrative audit events are stored in D1.
- The API is for native Android clients; it does not return browser dashboards or enable wildcard CORS.

## Endpoints
- GET /health
- GET /v1/bootstrap/status
- POST /v1/bootstrap/claim
- POST /v1/invitations/claim
- POST /v1/auth/challenge
- POST /v1/auth/session
- GET /v1/me
- GET /v1/admin/users
- GET /v1/admin/devices
- GET /v1/admin/audit
- POST /v1/admin/invitations
- POST /v1/admin/devices/:id/approve
- POST /v1/admin/devices/:id/revoke
- POST /v1/admin/users/:id/disable
- POST /v1/admin/users/:id/role
- POST /v1/auth/logout

## Cloudflare bindings and secrets
- D1 binding: DB -> s14-access-control
- Worker secrets: BOOTSTRAP_SECRET and JWT_PRIVATE_KEY_PKCS8_B64
- Never add secrets to source control, APK resources, logs, or screenshots.

## Integration status
This is the server-side foundation. Android still needs Keystore key creation, invitation QR claim, signed request generation, JWT and offline-lease verification, and a fail-closed gate before MainActivity/dashboard. Do not treat an APK as protected until Android integration and device tests are complete.