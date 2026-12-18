# Salary Pro Ultimate V3.5

Offline-first salary, attendance, overtime and paysheet manager. See `VAULT-AND-SECURITY-SETUP-SI.md` for Master Password encryption, OTP recovery, Firebase Functions deployment, Google Calendar authorization and Android notification setup.


## Salary Pro V3.5 security upgrade

The upgraded project includes an optional AES-256-GCM encrypted vault, PBKDF2-SHA256 Master Password wrapping, encrypted cloud backup with server-side recovery-key escrow, Authenticator TOTP / Email / SMS Vault recovery, server-controlled recovery enable/disable, scheduled native local reminders, and Android Google Calendar server-auth-code integration. Deploy Firebase Functions and Firestore rules and configure the required Firebase/Twilio/SMTP/Google OAuth secrets using `VAULT-AND-SECURITY-SETUP-SI.md` before relying on these services. The developer/admin recovery key means cloud backups are not end-to-end encrypted from the developer. The project styling is iOS-inspired; the included GitHub workflow builds an Android APK, not an iOS App Store build.


V3.6.48 Research integration work is isolated on `feature/research-centre-full-integration-v1.2.3`; it remains a development branch until all CI checks pass.

CI follow-up: V3.6.48 profile durability assertions aligned with the updated app version.


Phase 1 offline reliability work from the Build #950 baseline is isolated on `feature/phase1-offline-reliability-v3.6.51`. See [the Phase 1 design and acceptance checks](docs/OFFLINE-RELIABILITY-PHASE1.md). This branch is a QA candidate and is not a production release.


## Offline paysheet OCR (Phase 2 QA)

The paysheet OCR runtime is packaged locally for Android and Firebase Hosting builds. It uses pinned Tesseract.js 5.1.1 with the English LSTM-only model. The app does not upload the selected paysheet image for OCR; text and extracted values remain editable and must be checked before saving. Large OCR assets are cached on first use rather than during the app's initial Service Worker install.
