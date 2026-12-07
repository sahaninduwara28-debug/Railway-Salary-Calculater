# Salary Pro Staging Android Test Build — Setup

This setup is only for the `staging/firebase-admin-isolation` branch and the Firebase project `salary-pro-staging`. Do not use the Production Firebase Android configuration or the Production GitHub secret.

## 1. Register a separate Android app in Firebase

1. Open Firebase Console and select the **Salary Pro Staging** project (`salary-pro-staging`).
2. Open Project settings → General → Your apps → Add app → Android.
3. Use this exact Android package name:

   `lk.salarypro.ultimate.staging`

4. Use the app nickname **Salary Pro Staging**.
5. Register the app and download its `google-services.json` file.

Do not register this package in the Production Firebase project. This separate package lets the Staging APK install beside the existing Salary Pro app without replacing it.

## 2. Add a Staging-only GitHub Actions secret

1. Open the GitHub repository **Settings → Secrets and variables → Actions**.
2. Choose **New repository secret**.
3. Set the exact secret name:

   `GOOGLE_SERVICES_JSON_STAGING`

4. Paste the full contents of the `google-services.json` downloaded from the **Salary Pro Staging** Firebase project.
5. Save it.

Do not overwrite or reuse `GOOGLE_SERVICES_JSON`; the existing secret is reserved for the existing Android build configuration.

The staging build validates the Firebase project ID, project number and Android package before it runs. It fails closed if the supplied file points to Production or to the wrong Android package. The tracked Production `google-services.json` has been removed from this Staging branch so a local build cannot silently use it.

## 3. Start the Staging APK workflow

After saving the GitHub secret, tell the project assistant **"Staging Firebase secret is ready"**. The workflow is intentionally push-triggered only on a Staging-only trigger file; the assistant will update that file on `staging/firebase-admin-isolation` to start the run. This avoids relying on a manual workflow dispatch from the repository's default branch and prevents an accidental build before the Staging secret exists.

The workflow runs the Salary Pro regression tests, checks the Staging Firebase configuration and verifies the APK package ID and signing certificate. After it succeeds, download the artifact **Salary-Pro-Staging-Android-APK**.

The installed app name is **Salary Pro Staging** and its package ID is `lk.salarypro.ultimate.staging`.

## 4. Enable Google Sign-In (after the first build)

The workflow creates a separate Staging debug signing key and prints its SHA-1 and SHA-256 fingerprints in the GitHub Actions run summary.

If Google Sign-In is required:

1. Open the **Salary Pro Staging** Android app in Firebase Project settings.
2. Add the Staging APK SHA-1 fingerprint shown in the workflow summary.
3. Download the refreshed Staging `google-services.json`.
4. Update the GitHub secret `GOOGLE_SERVICES_JSON_STAGING` with the refreshed file.
5. Run the workflow again.

Email/password sign-in can be used for the initial Cloud Sync test. Google Sign-In and Google Calendar authorization should be verified separately after the SHA-1/OAuth configuration is complete.

## 5. Safe test procedure

Use a dedicated Staging test account and fictional test records only. Accept the Cloud Data Privacy & Consent notice, complete Cloud Sync, then check the Staging Admin PWA Users Directory. The Admin directory should show only the consented account metadata and encrypted-backup presence marker; it must not reveal salary, attendance, overtime, leave, paysheet or backup contents.

This workflow builds and uploads an APK only. It does not deploy the main app to Production, change Production Firebase, or modify the #243 baseline.
