# Salary Pro V3.6.12 Release-Test Build

This branch exists only to create a release-signed APK for controlled device testing.

- It uses the existing production APK signing key.
- It runs the FCM `validate_only=true` check.
- It must not publish a GitHub Release.
- It must not send an FCM notification to the `salary-pro-updates` topic.
- Do not merge this branch into production.
- The test APK is a preview; the eventual production release must use a higher version number.
