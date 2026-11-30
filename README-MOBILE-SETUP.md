# Salary Pro Ultimate V3.5 — Android/PWA setup

## Android APK

Requirements: Node.js 22, Java 21, and GitHub Actions access. The repository workflow generates `www/native-auth.js`, syncs Capacitor plugins, configures Firebase Gradle, and assembles the debug APK.

1. Add GitHub repository secret `GOOGLE_SERVICES_JSON` with the complete Firebase Android `google-services.json` content.
2. Verify the Android OAuth client uses package `lk.salarypro.ultimate` and the SHA-1 of the key used for the build. For Google Play release, add the Play App Signing SHA-1 too.
3. GitHub → Actions → Build Android APK → Run workflow. Download the `Salary-Pro-Android-APK` artifact.
4. Install the APK and test Google Sign-in, camera, biometric lock, local reminders, offline app usage and encrypted backup/restore.

## Firebase services

Read `VAULT-AND-SECURITY-SETUP-SI.md` for required Functions secrets, Identity Platform MFA, Firestore Rules, SMTP/Twilio OTP delivery and Google Calendar OAuth. Without those project-level configurations the UI is present, but the corresponding server-backed services will return setup errors.

## PWA / Web

Host `www/` on HTTPS. The checked-in `www/native-auth.js` is a web fallback; the Android build replaces it with the bundled native bridge. Local browser salary calculations can work offline after the app shell has been cached. Firebase sign-in, OTP delivery and Calendar import require network access.

## iOS note

The UI is iOS-inspired, but this workflow builds Android only. iOS requires a macOS/Xcode Capacitor build, iOS OAuth client and reversed client URL scheme. Native Google Calendar server-code exchange is currently configured for Android; use the web app on iOS until the native iOS OAuth flow is configured.

## Data migration

Capacitor WebView storage may be separate from Chrome/Safari PWA storage. Export a JSON backup before changing containers. When enabling the Master Password, the app moves future local data into the encrypted IndexedDB vault; old unencrypted backups must be handled separately. Test an encrypted export/restore before using real payroll records.


## Salary Pro V3.5 security upgrade

The upgraded project includes an optional AES-256-GCM encrypted vault, PBKDF2-SHA256 Master Password wrapping, encrypted cloud backup with server-side recovery-key escrow, Authenticator TOTP / Email / SMS Vault recovery, server-controlled recovery enable/disable, scheduled native local reminders, and Android Google Calendar server-auth-code integration. Deploy Firebase Functions and Firestore rules and configure the required Firebase/Twilio/SMTP/Google OAuth secrets using `VAULT-AND-SECURITY-SETUP-SI.md` before relying on these services. The developer/admin recovery key means cloud backups are not end-to-end encrypted from the developer. The project styling is iOS-inspired; the included GitHub workflow builds an Android APK, not an iOS App Store build.
