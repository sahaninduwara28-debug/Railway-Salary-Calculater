# Salary Pro Admin Android shell

This Android shell opens only the isolated Staging Admin PWA at
https://salary-pro-staging.web.app and exposes the Capacitor BiometricAuth
plugin to the Admin local device lock.

- Package ID: lk.salarypro.admin
- Firebase project: salary-pro-staging
- Biometrics are device-local only; they are not server-side MFA or data encryption.
- Admin APIs continue to enforce Firebase Admin UID and recent authentication.
- No production URL or production Firebase configuration is included.

The CI workflow generates the Android project and publishes a debug APK artifact.
The PWA remains available separately in Chrome.
