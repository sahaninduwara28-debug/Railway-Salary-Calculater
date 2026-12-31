# Admin FCM validate-only diagnostic

The Admin PWA exposes a `Check FCM permission (no message sent)` action. It calls
`POST /admin/fcm-diagnostics`, which obtains an access token from the dedicated
`FIREBASE_FCM_SERVICE_ACCOUNT_JSON` secret and calls Firebase Cloud Messaging
with `validate_only: true`.

The new behavioral test runs the real Cloudflare Worker handler locally in
Node 22 while mocking Google JWKS, OAuth, Firestore audit writes and FCM. No
external Google/Firebase request is made and no real notification can be sent.

It verifies:
- only the configured Admin UID can call the diagnostic;
- the FCM request is sent to the mock with `validate_only: true`;
- the response explicitly says `notificationSent: false`;
- the dedicated FCM service-account credential is used;
- the no-send diagnostic creates the expected server-side audit entry;
- the FCM payload is generic and contains no employee or bank details; and
- missing FCM credentials fail safely without falling back to the Firestore
  service-account credential.

This mock test verifies application behavior only. It does not prove that the
live Cloudflare Worker has a correctly configured FCM service-account secret
or that Firebase currently grants the required permission. That requires the
Admin PWA's real `Check FCM permission (no message sent)` action.
