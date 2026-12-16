# Phase 2 — MobSF Release APK Findings and Disposition

Date: 2026-12-16  
Application: Salary Pro Ultimate V3.6.50  
Branch: `feature/security-testing-build-930`  
Scanned artifact: signed `app-release.apk` (Release-Test; not publicly released)  
Scanner: MobSF v4.7.1  
Release scan run: https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/49845206372

## Result

The signed Release-Test APK scan completed successfully with:

- MobSF score: 54
- High findings: 0
- Warning findings: 6
- Informational/secure findings: 1

The earlier Debug APK scan showed two High findings, including `android:debuggable=true`. Those High findings are not present in the signed Release-Test APK. The Release APK manifest audit independently confirmed:

- `minSdkVersion=26`
- `android:allowBackup=false`
- `android:debuggable=false`
- APK signing certificate matches the existing Salary Pro release signing certificate.

## Finding-by-finding disposition

### 1. Legacy Android 8.0 support (MobSF warning)

The app minimum was raised from API 24 to API 26 (Android 8.0) in this security branch. MobSF still flags API 26 because the operating system release is old and may not receive current platform security fixes.

**Disposition: accepted compatibility risk for now.** Raising the minimum again would exclude Android 8.0/8.1 users. The project has not supplied a verified distribution of devices used by railway staff, so raising the minimum further without a compatibility survey would be an ungrounded product decision. Revisit the minimum API before public release using an agreed supported-device policy.

### 2. Firebase GenericIdpActivity (MobSF warning)

This is a Firebase Authentication browser/OAuth callback activity. Its exported filter is deliberately constrained to:

- action: `android.intent.action.VIEW`
- categories: `DEFAULT`, `BROWSABLE`
- URI: `genericidp://firebase.auth/`

A browser must be able to deliver the authentication callback. Adding an app-only permission or setting `exported=false` can block that browser return path and break Firebase OAuth flows. Do not disable it as a blanket MobSF fix.

**Disposition: retained with narrow callback allow-list.** The Release APK verifier now checks its exact callback filter and rejects broadened filters or unexpected exported components.

### 3. Firebase RecaptchaActivity (MobSF warning)

This Firebase Authentication callback activity receives the SMS phone-auth/reCAPTCHA return path. The app contains SMS multi-factor enrollment/challenge functionality. The exported filter is constrained to:

- action: `android.intent.action.VIEW`
- categories: `DEFAULT`, `BROWSABLE`
- URI: `recaptcha://firebase.auth/`

The external browser must be able to return the completed challenge. Blocking the callback can break SMS MFA verification.

**Disposition: retained with narrow callback allow-list.** The Release APK verifier now checks its exact callback filter.

### 4. Google Play Services RevocationBoundService (MobSF warning)

This service comes from the Google Sign-In/Play Services dependency and is guarded by:

`com.google.android.gms.auth.api.signin.permission.REVOCATION_NOTIFICATION`

**Disposition: retained with its dependency permission guard.** The Release APK verifier requires this exact permission and fails if it is missing or changed. Do not remove the service without verifying the Google Sign-In revocation lifecycle.

### 5. FirebaseInstanceIdReceiver (MobSF warning)

This is the Firebase Cloud Messaging receiver and is guarded by:

`com.google.android.c2dm.permission.SEND`

Google's Cloud Messaging documentation states that this permission is held by Google Play services and prevents other apps from invoking the receiver.

**Disposition: retained with its Google Play Services permission guard.** The Release APK verifier requires this exact permission and the FCM RECEIVE action.

### 6. AndroidX ProfileInstallReceiver (MobSF warning)

This receiver belongs to AndroidX Profile Installer. Android documentation describes it as a tooling receiver for synchronous baseline-profile operations, with its filters protected by:

`android.permission.DUMP`

**Disposition: retained with the DUMP permission guard.** It is not the app's payroll, attendance, or authentication entry point. The Release APK verifier requires the exact permission and known ProfileInstaller tooling actions. Removing it would reduce external profiling/tooling capability without a demonstrated benefit to end-user data protection.

## Security controls added

The manifest patch now sets `android:allowBackup="false"` on the application, while preserving existing Firebase and Capacitor declarations.

The Release APK verifier (`scripts/verify-android-release-security.py`) now validates the final, merged APK manifest rather than relying only on source-manifest inspection. It enforces:

- minimum API is at least 26;
- Android Auto Backup is disabled;
- Release APK is not debuggable;
- exactly the reviewed six exported components are present;
- MainActivity retains its MAIN/LAUNCHER entry point;
- Firebase OAuth/reCAPTCHA filters stay on their exact app-specific callback URIs;
- Google Play Services, Firebase Messaging, and ProfileInstaller permission guards remain intact;
- new or unexpected exported components fail the build.

Regression tests cover these allow-list, URI-filter, permission-guard and Release-manifest requirements.

## Operational boundary

All changes in this phase are confined to `feature/security-testing-build-930`. The protected baseline and `main` branch are not modified. The Release-Test APK is a test artifact only; no production GitHub Release, Firebase deployment, production-data mutation, or user notification blast is performed.

## References

- Firebase Android OAuth/OIDC sign-in flow and callback activity: https://firebase.google.com/docs/auth/android/openid-connect
- Firebase Android phone authentication and reCAPTCHA fallback: https://firebase.google.com/docs/auth/android/phone-auth
- Android exported component access-control guidance: https://developer.android.com/privacy-and-security/risks/access-control-to-exported-components
- Google Play Services Cloud Messaging receiver permission: https://developers.google.com/android/reference/com/google/android/gms/cloudmessaging/CloudMessagingReceiver
- AndroidX ProfileInstallReceiver and tooling-only purpose: https://developer.android.com/reference/androidx/profileinstaller/ProfileInstallReceiver
