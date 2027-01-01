# Salary Pro Ultimate — Cloud Data Access Notice (V3.5)

When a user accepts Cloud Sync, Salary, Attendance, OT, Profile, Paysheet and related records may be uploaded to Firebase Firestore. The current app writes required `privacyConsent` metadata and `firestore.rules` enforces it for each user write.

The authorized Developer/Admin UID is allowlisted and must pass the authenticated callable checks. The Admin directory now returns only consented-user metadata and aggregate counts; full backup data is fetched only after an administrator explicitly selects a user, through an audited callable. When the Master Password vault is enabled, cloud backups are AES-256-GCM ciphertext. The `adminReadUserData` callable Cloud Function can decrypt them using the server-held RSA recovery key and writes an audit record to `adminVaultAudit`. Therefore this is encryption at rest, not end-to-end encryption from the developer/admin.

Declining or revoking Cloud Consent blocks future app sync. It does not automatically erase cloud data that was uploaded earlier; deletion must be handled separately.

Never publish permissive Firestore rules or place service-account credentials, SMTP credentials, Twilio credentials, Google OAuth client secrets, or the RSA recovery private key in client code or GitHub. The RSA private key must be stored only as the Firebase Functions secret `VAULT_RECOVERY_PRIVATE_KEY`.

Before production release, deploy `firestore.rules` and `functions/index.js`, configure all required Firebase Functions secrets, and test with a non-production account.
