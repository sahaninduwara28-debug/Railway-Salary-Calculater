# Salary Pro Staging Admin Setup

This branch isolates the Admin PWA and Admin Cloud Functions from the production Firebase project.

## Staging project values

- Firebase project ID: `salary-pro-staging`
- Web app ID: `1:938399497375:web:63609f0ea641aa8c3ab6aa`
- Admin UID: `dpNXkKRd8Zc2Uwd3xByDlLrRbHW2`
- Admin Hosting site / Passkey RP ID: `salary-pro-staging.web.app`
- Passkey expected origin: `https://salary-pro-staging.web.app`

The Firebase web API key is a public client identifier and is configured in `admin/index.html`. Do not put service-account keys, private keys, SMTP credentials, OTP peppers, or other server secrets in this file or in Git.

## Isolated files

- `admin/index.html`: staging Firebase Web SDK config and staging Admin UID.
- `functions/index.js`: staging Admin UID and staging WebAuthn RP ID / origin.
- `firestore.rules`: staging Admin UID.
- `.firebaserc`: default project and Admin Hosting target point to staging.
- `scripts/test-admin-dashboard.js`: guards against production Admin IDs and origins leaking into staging.

## Before any deployment

1. Confirm in Firebase Console that the Hosting site `salary-pro-staging` exists and serves the exact origin above. If a different site ID is used, update both WebAuthn constants and the Hosting target together.
2. Confirm the staging Admin account exists, its email is verified, and its UID exactly matches the value above.
3. Configure all required Cloud Functions secrets in the staging project. Do not copy production private credentials blindly; create staging-specific values and OAuth credentials where required.
4. Confirm the staging project has the required Firebase products and APIs enabled, and review Spark-plan limits. TOTP MFA through Firebase Identity Platform may require an upgrade.
5. Confirm Google OAuth authorized domains and redirect settings include the staging domains.
6. Run the Admin regression tests and Functions syntax/lint checks.
7. Only after explicit owner approval, deploy staging Functions, Firestore rules/indexes, and Admin Hosting. Never deploy this branch to the production project.

## Safety

- This branch is staging-only. Do not merge it into `main` or the production release branch.
- Do not change the #243 known-good baseline.
- No Firebase deployment is performed by these source changes.
- The staging Firestore database starts empty; staging user records must be created by signing into the staging app and explicitly consenting to cloud sync.
