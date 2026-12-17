# Raw Recovery Protection — isolated Android QA build

- Purpose: produce a separate Release-Test APK to manually validate the Raw Recovery Manager download and Android file-picker flow on a physical device.
- Source branch: `security/masvs-audit-build-950`
- Source commit: `c9dce51b05bd01d04fe85ffedbf3d2e1750a5479`
- App version: `3.6.50`
- This branch is for QA only. It is not a production release branch; do not merge this trigger note into `main` or `baseline/build-426`.
- The downloaded raw recovery `.txt` is not encrypted. Keep any real recovery export private and use synthetic test content for device validation.
