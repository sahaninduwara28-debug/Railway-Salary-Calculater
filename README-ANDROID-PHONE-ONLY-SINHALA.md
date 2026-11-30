# Salary Pro Ultimate V3.5 — Android phone-only workflow

## What this repository provides
- PWA files in `www/` for HTTPS hosting.
- GitHub Actions workflow that builds an Android debug APK and attaches it as a workflow artifact.
- Capacitor native bridge for Firebase Google sign-in, camera, biometric auth, local notifications and Android Google Calendar authorization.

## Upload using only an Android phone
1. Download and extract this ZIP using your phone's Files app.
2. Open GitHub in Chrome and sign in.
3. Upload the *contents* of the `Railway-Salary-Calculater-main` folder to your existing repository root, including `.github/` and `scripts/`.
4. Commit the changes to `main`.
5. GitHub → Settings → Secrets and variables → Actions → New repository secret. Add `GOOGLE_SERVICES_JSON` with the complete Android `google-services.json` content.
6. Open **Actions** → **Build Android APK** → **Run workflow**.
7. When completed, open **Artifacts** and download `Salary-Pro-Android-APK`. Install the APK.

## Firebase setup before using security services
Follow `VAULT-AND-SECURITY-SETUP-SI.md`. Configure Firebase Functions secrets, deploy Functions and Firestore Rules, enable Identity Platform MFA, and configure SMTP/Twilio and Google OAuth. Without these external settings the app displays clear setup errors for the related services; it cannot send real OTPs or connect Calendar by itself.

## Publish the PWA
Host the contents of `www/` on an HTTPS host. The checked-in `www/native-auth.js` is a web fallback; the Android workflow overwrites it with the bundled Capacitor bridge before packaging.

## iOS reality check
This repository workflow builds Android only. The UI is iOS-inspired, but a native iPhone build needs macOS/Xcode, an iOS OAuth client and reversed client URL scheme. The current native Google Calendar server-code flow is configured for Android; on iOS use the web version until a separate native iOS OAuth setup is completed.

## Before using real payroll data
- Export a JSON backup before changing device containers or reinstalling.
- Test Master Password setup, restart/unlock, encrypted export/restore and OTP recovery with a non-production account.
- Verify salary and leave calculations with known payroll samples.
- A Firebase Functions recovery private key is provided separately and must never be committed to GitHub. Keep a secure offline copy.
