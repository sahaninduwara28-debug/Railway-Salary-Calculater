# Salary Pro V3.5.4 — Android security hardening from Build #283

## Reference and safety boundary
- Source baseline: Build #283, commit `fc2c155eb89ba748c6a7d3117cd9a811cff9bfde`.
- The #283 APK remains an unchanged rollback/reference artifact.
- This work is on `security/salary-pro-build-283-hardening-2026-12-07`.
- The existing salary/attendance/OT/leave, vault, calendar, sync, diagnostics and biometric flows are retained. Only the Android access/privacy lifecycle and release version are changed.

## Changes
1. **Immediate Auto Lock** is available as a timing choice. It means the app locks when it leaves the foreground; it does not lock while the user is actively using the app. Existing timed choices (15 seconds through 60 minutes) remain.
2. **Android `FLAG_SECURE`** is applied to the native Activity on creation, resume and configuration changes. This blocks Android screenshots, screen recordings and Recent Apps snapshots for the Salary Pro window.
3. **Background / foreground lifecycle bridge** sends native Activity state to the web app. It locks immediately when the zero-second option is enabled and re-checks elapsed inactivity when returning from background.
4. **Rotation protection** adds Android configuration-change handling without forcing portrait/landscape. The native window security flag is re-applied; when the lock overlay is active, the dashboard remains hidden. The PWA manifest permits rotation too.
5. **Existing safeguards retained:** startup/reload App Lock, PIN, biometric unlock, PIN fallback, existing failed-PIN throttling, and encrypted vault flow.

## Build validation
- JavaScript syntax checks and lifecycle regression tests run in CI.
- The native patch is tested for idempotency, Activity configuration values, FLAG_SECURE and lifecycle hooks.
- Gradle APK build compiles the generated Android native Activity.
- A physical-device test is still required for TECNO/Android-specific Recent Apps snapshots, actual biometric prompts, screen-off/rotation timing and Android 15 behavior. A CI success is not a substitute for that device test.

## Expected Android tests
1. Enable App Lock and select Auto Lock = Immediately.
2. Open Salary Pro, press Home / open another app: Salary Pro should require PIN or fingerprint on return.
3. Open Recent Apps: Salary Pro preview should be hidden.
4. While locked, rotate portrait/landscape: the lock screen should remain; dashboard data must not flash.
5. Restart the phone and open Salary Pro: startup App Lock should remain.
6. Select 15 seconds / 5 minutes: the existing inactivity delay should still work.

`FLAG_SECURE` prevents normal Android capture paths; it cannot stop an external camera from photographing the screen or protect data if device storage itself is compromised.
