# Salary Pro Ultimate V3.6.0 — Android/PWA setup (Free-first)

## Current source and tested APK

- Main app source for this release: `release/v3.6.0`.
- Latest successful V3.6.0 Android build: [Build #407](https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/48550675655).
- APK artifact: `Salary-Pro-Android-Release-V3.6.0`.
- Keep the older Build #243 baseline as a separate, intact reference/rollback point.
- CI checks passed for salary calculations, configurable payroll settings, Calendar import, native Calendar bridge, backup validation, Cloud Sync/Sally rules, offline startup, encrypted restore/save, biometric App Lock, Auto Lock, screenshot protection, account deletion and V3.6.0 navigation. These are CI tests; real-device acceptance testing is still required.

## What works without Cloud Functions

Salary and leave calculations, attendance/OT records, the offline-first app shell, local data management and supported Android local reminders are designed to work without deploying Firebase Cloud Functions.

### Android Google sign-in

1. Enable Google as a provider in Firebase Authentication.
2. The Android package is `lk.salarypro.ultimate`.
3. The Android build workflow reads the complete `google-services.json` contents from the GitHub Actions repository secret named `GOOGLE_SERVICES_JSON`.
4. Register the SHA-1 fingerprint of the signing key used by the build in the Firebase Android app/OAuth configuration.

Important: `GOOGLE_SERVICES_JSON` is a **GitHub Actions repository secret**, not a Firebase Functions secret and not the Secret Manager value used by the Calendar bridge.

### Android Google Calendar — V3.6.0 on-device route

The V3.6.0 Android app uses the native `SalaryProCalendarAuthorization` bridge and Google Play Services `AuthorizationClient`. It requests read-only access to events on calendars owned by the Google account (`calendar.events.owned.readonly`), receives a short-lived access token on the device, and calls the Google Calendar API directly.

- Use the same Google account for Salary Pro sign-in and Calendar connection; the app checks the account email.
- Connect in Settings → Google Calendar, approve the read-only permission, then import the current or selected historical months.
- This native V3.6.0 route does **not** use a server authorization code, Firebase Functions, a stored server refresh token, `GOOGLE_OAUTH_CLIENT_ID`, or `GOOGLE_OAUTH_CLIENT_SECRET`.
- The token is short-lived. Reconnect through Settings if Google asks for permission again.
- Internet access and the Google Calendar API are required for imports.

The browser/PWA route uses a Google sign-in popup with the Calendar read-only scope. Its token is session-based, so the user may need to reconnect after reopening the browser.

### Optional Firebase cloud services

Cloud Sync is optional and requires the user to accept the in-app Cloud Data Privacy & Consent notice. Follow the quotas and billing limits of the Firebase project.

These are separate optional server-backed features; they are **not prerequisites** for offline calculations, Firebase Google sign-in, or V3.6.0 Android on-device Calendar:

- Remote Vault recovery by Authenticator, Email or SMS.
- Cloud recovery-key escrow and admin decrypt/recovery.
- Server-side Google OAuth token exchange (legacy/optional server route).
- Sally cloud AI replies.

These may require Firebase Cloud Functions, additional project billing, and external providers such as SMTP or Twilio. Do not deploy them or create paid services just to make standard Android Calendar connection work. Read `VAULT-AND-SECURITY-SETUP-SI.md` before enabling an optional server feature.

## Android build and install

Requirements: Node.js 22, Java 21, and GitHub Actions access.

1. Open GitHub → Actions → Build Android APK.
2. Run the workflow from the intended source branch; for this release use `release/v3.6.0`.
3. Download `Salary-Pro-Android-Release-V3.6.0` from the successful release run.
4. Export a JSON backup from the currently installed app before replacing it.
5. Install the APK and complete the device checks below.

## Real-device acceptance checklist

- Google sign-in and account profile completion.
- Native Google Calendar connection, same-account matching, current-month import and historical-month import.
- Salary settings, attendance, OT, leave balances, paysheet save/restore and offline startup.
- Fingerprint/face unlock and PIN fallback.
- Screenshot/screen-recording protection: confirm default ON, turn OFF from Settings when the user permits capture, then turn it ON again.
- Screen rotation, returning from background, app relaunch and Auto Lock.
- Android notification permission, test notification and scheduled reminders.
- Encrypted Vault creation/unlock, export and restore using a separate test copy before relying on production payroll data.
- Cloud Sync only after consent and after a verified backup exists.

Do not treat a green GitHub build as proof that every phone-specific flow has passed. Record the phone model, Android version, APK build number and diagnostic error when a test fails.

## Data migration and privacy

Capacitor WebView storage may be separate from Chrome/PWA storage. Export a JSON backup before moving between app containers or installing a new build. When Master Password Vault is enabled, future local data is stored in the encrypted IndexedDB vault; keep the password safe and verify an export/restore before using the only copy of payroll records.

The recovery-key escrow design means an administrator who controls the private recovery key can decrypt cloud recovery backups. This is storage encryption with recovery, not developer-blind end-to-end encryption.

## iOS note

The current workflow builds Android APKs only. The V3.6.0 native Calendar bridge is Android-specific. An iOS app needs a separate macOS/Xcode Capacitor build and native Calendar implementation; the web/PWA route can be used in the meantime.
