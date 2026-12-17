# Salary Pro Ultimate — OWASP MASVS baseline assessment

**Assessment source:** Build #950 source, V3.6.50 Release-Test  
**Baseline commit:** `79a0622a49d0b171848115745d41b3635dbdcd84`  
**Baseline branch:** `feature/backlog-polish-after-build-939`  
**Assessment branch:** `security/masvs-audit-build-950`  
**Status:** Initial evidence-based review; not a certification, penetration test or declaration of MASVS compliance.

## Scope and review approach

Salary Pro is a Capacitor Android/WebView application backed by Firebase. It stores salary, attendance, overtime, leave and paysheet information, so the assessment emphasizes local storage, cryptography, authentication/authorization, privacy, platform controls and cloud backup.

Use the OWASP MASVS control groups and the current MAS Testing Profiles as a risk-based checklist. The initial target is **MAS-L1 plus MAS-P**, with selected MAS-L2 checks for local data and physical access. MAS-R resilience requirements remain a separate decision; no anti-tampering or reverse-engineering resistance claim is made.

## Verified Build #950 CI evidence

- Android Release-Test Build #950 succeeded from the baseline commit above: [Actions run](https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/49962107801).
- Security and Quality Audit #32 succeeded with all four jobs: [Actions run](https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/49962107783). Jobs covered Firestore Emulator rules, critical security/regression tests, production dependency advisories and Semgrep JavaScript/secret-pattern scanning.
- Build #950 successfully ran final merged-manifest checks, APK signing verification and a pinned MobSF v4.7.1 Release-Test APK scan. The sanitized MobSF summary was uploaded as artifact ID `17075461328`; the APK artifact is ID `17075133224`. The MobSF artifact contents still need to be reviewed in detail before individual Build #950 findings can be accepted or closed.
- A previous MobSF finding-disposition report exists at `SECURITY-PHASE2-MOBSF-FINDINGS.md`, but it belongs to an earlier Build #930 security scan. Its score/findings must not be silently attributed to Build #950.
- Security and Quality Audit #39 succeeded on this assessment branch: [Actions run](https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/49985063426). All five jobs passed, including the new Trivy filesystem baseline.
- Security and Quality Audit #40 also succeeded on the report-summary refinement commit: [Actions run](https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/49985306635). All five jobs passed again, including the Trivy report summary and redaction/formatting tests.
- Trivy report-only scan returned **0 vulnerabilities, 0 misconfigurations, 0 potential secrets and 0 licence findings** for this repository source snapshot. This is the configured filesystem scanner output only; it is not a certification, runtime test, or proof that the Android app has no security issues.
- Sanitized Trivy summary artifact ID `17084384601` was uploaded. It omits raw secret matches and source excerpts.


## Build #950 MobSF finding-by-finding disposition

**Scanned artifact identity verified:** Salary Pro Ultimate V3.6.50, package `lk.salarypro.ultimate`, Release-Test APK, source commit `79a0622a49d0b171848115745d41b3635dbdcd84`. APK size in the artifact and MobSF summary matches at 10,991,303 bytes. APK signing SHA-1/SHA-256 match the existing release certificate recorded by CI.

**MobSF v4.7.1 result:** score 54; 7 parsed entries: 6 warnings and 1 secure finding. The sanitized summary contains no High/Critical entries, but the full raw MobSF report was deliberately not retained, so this is not a claim that every possible issue was exhaustively reviewed. The score is a scanner score, not a percentage-security rating.

| MobSF finding | Build #950 evidence and manual interpretation | Disposition |
|---|---|---|
| Android 8.0/API 26 can be installed | `minSdkVersion=26` is explicitly present in the final APK. Android maps API 26 to Android 8.0. The warning is about allowing installation on an old OS; it does not by itself demonstrate a defect in Salary Pro code. Actual device exposure depends on each device/vendor security patch level. | **Accepted compatibility risk for now.** Do not raise the minimum without a Railway staff device inventory and supported-device decision. Before public rollout, gather OS version and security patch level (not IMEI or other identifiers). |
| Firebase `GenericIdpActivity` exported without its own permission | Final merged manifest contains only the `VIEW` + `DEFAULT` + `BROWSABLE` callback with `genericidp://firebase.auth/`. Firebase documents its Android OIDC flow as opening a Custom Chrome Tab and returning a pending authentication result through the SDK. The exact callback is required for that browser return path. | **Retain; not a blanket vulnerability.** Keep the exact URI allow-list. Do not set `exported=false` or add an app-only permission that blocks the browser callback. Regression test already rejects broader filters. |
| Firebase `RecaptchaActivity` exported without its own permission | Final merged manifest contains only the `VIEW` + `DEFAULT` + `BROWSABLE` callback with `recaptcha://firebase.auth/`. Firebase Phone Auth documents the reCAPTCHA fallback path; the browser must return the verification result to the app. | **Retain; not a blanket vulnerability.** Keep the exact URI allow-list and test phone-auth/reCAPTCHA return on a device. Do not disable the callback to improve a scanner score. |
| Google Play Services `RevocationBoundService` permission protection level needs checking | Final merged manifest declares `com.google.android.gms.auth.api.signin.permission.REVOCATION_NOTIFICATION`. The release manifest verifier checks this exact guard, but the permission is declared outside this APK, so the static APK manifest alone cannot prove the permission owner's protection level on every installed Google Play services build. | **Open verification item.** Keep the dependency service and permission. On a test device, query the installed permission owner and protection level (PackageManager/ADB) before closing this warning. Do not remove the service or invent a replacement permission. |
| Firebase `FirebaseInstanceIdReceiver` permission protection level needs checking | Final merged manifest declares `com.google.android.c2dm.permission.SEND` and the expected FCM RECEIVE action. Google documents that this permission is held by Google Play services and prevents other apps from invoking the receiver. | **Retain; dependency guard verified.** Separately audit app code for deprecated Instance ID API usage: current Firebase docs warn that Instance ID support may shut down as early as 2027-09-29. The presence of this receiver alone does not prove Salary Pro calls a deprecated API. |
| AndroidX `ProfileInstallReceiver` permission protection level needs checking | Final merged manifest declares `android.permission.DUMP` and only the four known ProfileInstaller actions. AndroidX describes this receiver as tooling-only and says its filter is defined with the dump permission. | **Retain; expected dependency tooling component.** Do not remove it as a generic scanner fix; the release verifier checks the exact permission and action allow-list. |
| Firebase Remote Config disabled (secure) | MobSF marked this as SECURE. There is no remediation required for this finding. | **No action.** |

### Build #950 merged-manifest verification

The Build #950 CI log confirms all of the following against the final APK, not only source XML:

- `android:allowBackup=false`; `android:debuggable=false`; `minSdkVersion=26`.
- Exactly six exported components: MainActivity, the two Firebase callback activities, RevocationBoundService, FirebaseInstanceIdReceiver and ProfileInstallReceiver.
- The two Firebase callback filters match their exact app-specific schemes/host/path.
- The three dependency permission strings are present exactly as expected.
- APK signing certificate SHA-1 and SHA-256 match the configured release certificate.

### MobSF review conclusion

No confirmed Salary Pro application-code vulnerability was established by the six sanitized warning titles. Four warnings are expected SDK/dependency components with narrow manifest restrictions; one is a platform-age compatibility warning; one remains open until the Google Play services permission protection level is checked on-device. The lack of a raw report limits deeper code/line-level conclusions. No production code or manifest change is justified by these warnings alone.

### Follow-up queue from this review

1. **Device check:** record the protection level and declaring package for `REVOCATION_NOTIFICATION` on TECNO KM7 and one other supported device; do not collect device identifiers.
2. **Compatibility policy:** inventory Android OS versions and security patch levels among intended Railway users before raising `minSdkVersion`.
3. **FCM maintenance:** inspect token registration code for deprecated Instance ID APIs before the Firebase 2027 shutdown window.
4. **Next audit:** begin a storage data-flow inventory covering WebView localStorage, IndexedDB vault, temporary caches, diagnostics, logs, paysheet OCR, CSV/export paths and Android backup/screenshot exposure.

## Build #950 storage and data-flow review

**Scope:** Source-only review at baseline commit `79a0622a49d0b171848115745d41b3635dbdcd84`. Synthetic data and static source inspection only; no production user records were accessed.

### Data location inventory

| Data path | Current behavior observed in source | Security interpretation |
|---|---|---|
| Main app state | `readInitialState()` reads `localStorage.salaryProUltimate`. When Master Password Vault is disabled, `persist()` writes the normalized state back as JSON. State includes attendance entries, OT ledger, salary settings/history, profile and paysheet fields/text. | **P1 — plaintext at rest when Vault is OFF.** PIN/biometric App Lock does not encrypt this JSON. Android application sandbox and screen-capture protection are useful layers, but they are not record-level encryption. |
| Master Password Vault | When enabled, `www/vault.js` stores a `salarypro-vault-v1` envelope in IndexedDB (`salary-pro-secure-vault`, `vault/main`). Payload uses AES-256-GCM with 12-byte IV; password wrapping uses PBKDF2-SHA-256 with 310,000 iterations. | Encrypted-at-rest path verified in source. The current WebCrypto data key is imported as extractable so password rewrapping can export it. Do not describe it as hardware-isolated. |
| Local raw recovery copy | If JSON parsing of `salaryProUltimate` fails, `readInitialState()` preserves a duplicate in `localStorage.salaryProRecoveryRaw`. The new Raw Recovery Manager exports the exact text, requires the downloaded file to be selected and byte-for-byte/SHA-256 verified, then requires the user to type `CLEAR`. | **P1 lifecycle implemented on the security branch.** The matching malformed source is cleared only after verification; newer valid app state is preserved; changed unreadable source or modified recovery copy blocks cleanup. The exported `.txt` remains unencrypted and must be stored privately. Android-device file-picker/download behavior still needs manual confirmation. |
| Local App Lock | PIN is stored as a PBKDF2-derived verifier (150,000 iterations); a legacy SHA-256 verifier is also accepted for migration on successful unlock. Biometric/WebAuthn is an unlock factor. | Access-control convenience barrier only; it is not a substitute for the Master Password Vault. Legacy verifier compatibility remains a migration item. |
| Local preferences and consent | Theme, language, week start, feature toggles, cloud-consent metadata and app lock markers are in localStorage. Firebase web config is also stored/read there. | Preferences/consent metadata are not payroll records. Firebase client configuration is not a private service credential; private OAuth/SMTP/FCM keys remain server-side secrets. |
| Local diagnostics | Up to 300 structured events are saved in localStorage. Capture is local-only and export is explicit. The safe-text filter removes URLs' query strings, emails, common secrets, currency values, long numbers and long tokens; a regression enhancement now also removes labelled payroll values, old-format NICs and employee IDs from error strings/stacks. | **P2 — local, not encrypted telemetry.** It is bounded and privacy-filtered, not automatically uploaded. Review before manual export. Redaction is defense-in-depth, not a guarantee against all future error formats. |
| Backup and CSV export | With Vault ON, JSON backup contains the encrypted envelope. With Vault OFF, backup code explicitly warns and asks for confirmation before exporting plaintext state. CSV export always writes date/type/hours/note data as a normal CSV after the user requests it. | Explicit user exports are plaintext files outside the app's storage protections. The user must save/share/store them securely. |
| Paysheet OCR | Selected image is previewed via an object URL; Tesseract.js is loaded from a CDN if needed and called with `recognize(file,'eng')`. Recognized text (up to 5,000 chars) is saved in the app state. | The inspected code passes the file to in-WebView OCR and does not explicitly upload the image. OCR text inherits the state storage behavior: encrypted when Vault ON, plaintext localStorage when Vault OFF. The OCR library/worker/model may be fetched from the CDN. |
| Service Worker cache | The native WebView unregisters legacy service workers; web shell cache stores application shell/static same-origin GET responses. No salary state write or POST response caching was found in the reviewed service worker. | No direct payroll-record cache path identified in the service worker. This does not replace a full runtime traffic/storage capture. |
| Cloud Sync | Cloud consent is required. If Vault is ON, the app uploads `encryptedBackup` containing the encrypted envelope. If Vault is OFF, the queued first-backup path writes `state: normalizeState(state)` to Firestore in plaintext JSON. Firestore rules scope client access to the owner and require versioned consent. | **P1 — cloud copy is unencrypted when Vault is OFF, even after cloud consent.** Consent is authorization/permission, not encryption. UI and privacy notice must clearly say this before enabling sync. |
| Cloud recovery/admin | Cloud Functions store server-side Calendar refresh tokens and Vault OTP/recovery materials in collections blocked to direct clients. `adminReadUserData` checks the fixed admin UID, can unwrap the server recovery envelope and returns decrypted state; an audit record is written. | This is intentional server-assisted recovery/admin access and is **not end-to-end encryption against the service operator/admin**. Current Security Center disclosure states this boundary. Admin UID and privileged access should be reviewed before public release. |
| Cloud Functions logs | Reviewed log statements contain account UID, error name/code and bounded Google OAuth error descriptions in some failure paths. The source does not log refresh tokens, access tokens, authorization codes or full Calendar event payloads. | **P2 — minimise persistent identifiers/error detail.** Keep logs diagnostic-only; prefer short error codes and avoid stable user UIDs where a correlation hash or operation ID is sufficient. |

### Changes made on the security branch

1. Security Center now explicitly displays that the main salary/attendance/paysheet state is unencrypted local JSON while Master Password is OFF; it also states that PIN/biometrics lock the app but do not encrypt stored records.
2. When a `salaryProRecoveryRaw` item exists, Security Center shows a separate warning that an unencrypted raw recovery copy remains. It is not silently deleted because it may be the only recoverable copy of damaged user data.
3. A Raw Recovery Manager now adds a three-step export, exact file verification and typed-confirmation cleanup flow. The matching damaged source is removed only after same-session SHA-256 verification; newer valid app state is preserved; changed unreadable sources or modified local copies block cleanup. Eight synthetic regression checks cover these safety paths.
3. Developer Diagnostics sanitization now additionally removes labelled salary/net-pay/OT/bata/deduction/amount values, old-format 9-digit-plus-V/X NICs, and labelled employee IDs from free-text error messages/stacks.
4. Raw Recovery Manager implements export → select exact downloaded file → SHA-256/byte-for-byte verification → typed `CLEAR`; it retains changed or unreadable sources and preserves newer valid state.
4. Regression tests use synthetic canary values only and prove these values do not appear in exported diagnostic JSON.


- Security and Quality Audit #51 succeeded after the encrypted Cloud Sync gate was added: [Actions run](https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/49998862414). All five jobs passed, including the updated cloud-upload regression checks and the 32 Firestore Emulator checks.
- The security branch now blocks new manual and automatic cloud uploads while the Master Password Vault is OFF. Offline use and restoring an existing legacy cloud backup remain available. When Vault is ON, uploads use the AES-256-GCM envelope only.
- The old plaintext automatic-upload branch has been removed rather than left behind a guard. No existing Firebase cloud documents were changed or deleted; no production Firebase deployment was performed.

### Security verification

- Security and Quality Audit #53 succeeded after adding the Raw Recovery Manager: [Actions run](https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/50002698791). All five jobs passed: critical regression suite (22 checks, including 8 raw recovery tests), Firestore Rules Emulator (32 checks), dependency audit, Semgrep and Trivy.
- Security and Quality Audit #44 succeeded: [Actions run](https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/49997542028).
- All five jobs passed: critical regression tests (21 checks), Firestore Rules Emulator (32 checks), dependency audit, Semgrep and Trivy.
- The current storage changes do not alter the salary state schema, PIN hash derivation, AES vault envelope, Firebase rules or cloud payload formats.
- The new diagnostics test confirms synthetic salary values, an old-format NIC and employee ID are redacted. This is a targeted regression check, not proof that every future free-form error string is safe.

### Remediation order

1. **P1 — Make encryption state unmistakable:** keep the new warning; before public release decide whether Master Password should be required before cloud sync or before storing records. Do not silently change the current offline-first flow.
2. **P1 — Raw recovery lifecycle:** **implemented on the security branch and covered by eight synthetic regression tests.** The app requires export, selection of the downloaded file, exact content and SHA-256 verification, then typed `CLEAR` confirmation. A matching malformed source is removed only after verification; newer valid state is kept; a changed unreadable source prevents cleanup. Manual Android-device confirmation of the download and file picker is still required.
3. **P1 — Cloud Sync privacy:** **implemented and CI-verified on the audit branch.** New manual and automatic cloud uploads require the encrypted Vault; the old plaintext auto-upload path has been removed. Existing legacy cloud backup restore remains available. Before production release, test encrypted migration on a physical device and explicitly decide how users without Master Password should be informed.
4. **P2 — Legacy PIN verifier:** migrate the SHA-256-only legacy verifier on successful unlock and eventually remove legacy acceptance after a compatibility window.
5. **P2 — Cloud log minimisation:** remove unnecessary UID and provider error detail from Cloud Logging; preserve only operation IDs, safe error codes and required audit metadata.
6. **Device validation:** inspect WebView localStorage/IndexedDB, app backup restore behavior, clipboard/export destinations, screenshot blocking and Android Keystore capability on TECNO KM7 using synthetic records.

## MASVS control-group review

| Control group | Current evidence in Build #950 source | Initial status | Gap / next verification |
|---|---|---|---|
| MASVS-STORAGE | Main storage inventory added above. Master Password Vault encrypts state in IndexedDB; plain localStorage remains the default while Vault is OFF; cloud sync mirrors plaintext state when Vault is OFF. | Partial — P1 findings | Decide whether Master Password is required before cloud sync or data entry; add explicit raw-recovery export/clear lifecycle and validate on a device. |
| MASVS-CRYPTO | Vault uses AES-256-GCM with 12-byte IVs; Master Password key wrapping uses PBKDF2-SHA-256 with 310,000 iterations; server recovery wrapping uses RSA-OAEP-SHA256. Cloud Functions AES-GCM tests validate key/IV/tag sizes and tamper rejection. | Partial | WebView data key is imported as extractable because the current password rewrap flow exports it. Android Keystore is design-audited but not integrated. Server-assisted recovery means this is not end-to-end encryption against the recovery-key operator. Keep the existing envelope compatible while evaluating a device-local wrapper. |
| MASVS-AUTH | Firebase Authentication; user backup reads/deletes are UID-scoped; writes require versioned UID-bound cloud consent; server-only recovery/token collections deny direct client access. | Partial | Manually verify all sign-in/MFA/recovery paths, OTP abuse/rate limits, admin callable authorization and account deletion on device. |
| MASVS-NETWORK | Firebase/Google service integrations are present; App Check and consent-related regression tests exist. | Partial | Capture and review runtime network behavior for the Android app and Cloud Functions. Verify HTTPS/TLS behavior, token handling, redirect destinations and absence of sensitive records in URLs/logs. No certificate-pinning claim is made. |
| MASVS-PLATFORM | Release APK verifier checks min SDK, `debuggable=false`, `allowBackup=false`, MainActivity entry point, exported-component allow-list and narrow Firebase callback URIs. Native patch enables `FLAG_SECURE` by default and reapplies the setting on lifecycle/rotation events. | CI-verified, device check pending | Confirm merged manifest and screen-capture behavior on the target TECNO KM7. Review WebView JavaScript-interface exposure and all exported intents with the final APK. |
| MASVS-CODE | Semgrep JavaScript/secret rules, npm production dependency audit, regression tests and manifest checks run in CI. | Partial | Trivy filesystem scan now runs for vulnerabilities, misconfigurations, secrets and licences. Audit #39 passed; the sanitized first-pass artifact is ready for triage. Keep it report-only until findings and false positives are reviewed, then enable carefully chosen blocking thresholds. |
| MASVS-RESILIENCE | MobSF static analysis and explicit manifest checks exist. | Not fully assessed | Static analysis does not establish runtime resilience. Decide whether MAS-R is in scope; run authorized dynamic checks on a test device and assess debug/tamper exposure without adding invasive root-detection behavior by default. |
| MASVS-PRIVACY | Consent-bound Firestore access and privacy-safe Sally counters are verified. Storage review now records plaintext local/cloud paths when Vault is OFF and server-admin recovery access. | Partial — disclosure decision needed | Align Cloud Sync consent and privacy notice with the plaintext path; review admin access, retention/deletion, Google/Firebase providers, AI consent and user exports. |

## Existing controls — preserve unless a tested replacement exists

1. Firestore user backup access remains owner-scoped; admin access is server-mediated and consent-checked, not a blanket client read rule.
2. Cloud recovery tokens, OTP records, Calendar tokens and admin audit collections remain inaccessible to ordinary Firebase clients.
3. Encrypted backup restore must preview/decrypt and validate before committing the imported envelope.
4. Native Android screen-capture protection defaults to enabled; the user's saved preference is reapplied on resume and rotation.
5. Firebase OAuth and reCAPTCHA callback activities must remain accessible only through their exact app-specific browser callback filters. Do not “fix” MobSF warnings by breaking sign-in/MFA callbacks.
6. Do not change the existing AES-GCM vault format or Master Password/recovery behavior as part of a scanner-only improvement.

## Prioritized remediation / verification queue

| Priority | Work item | Safe approach / acceptance evidence |
|---|---|---|
| P1 | Review the Build #950 MobSF summary | **Completed:** downloaded the exact Build #950 APK and sanitized scan artifact, verified source/signing identity and documented all seven parsed findings. Two follow-up checks remain: device permission-owner protection level and supported Android OS/security patch inventory. |
| P1 | Trivy baseline | Added in Audit #39; report-only run passed and sanitized artifact uploaded. Review findings and false positives before adding CI gates. |
| P1 | MASVS storage inventory | Next: map WebView localStorage, IndexedDB vault, temporary caches, diagnostics, OCR, CSV/export and backup/screenshot paths using synthetic records. |
| P1 | Firebase rules and callable authorization | Keep Emulator tests on a demo project; extend negative tests for cross-user, unauthenticated, admin and malformed requests. Never point test suite at production. |
| P2 | Keystore capability lab | Build a test-only native probe for AES-GCM encrypt/decrypt, tamper rejection and reported key security level. Do not alter the production vault envelope until cross-device and recovery tests pass. |
| P2 | Dynamic device checks | Test install/update, offline unlock, background/foreground, screenshots, backup/restore and recovery on TECNO KM7. |
| P2 | Network/privacy review | Verify real app endpoints and provider flows using test accounts and synthetic records; redact tokens and payloads in reports. |

## Important cryptography boundary

The current vault protects saved data with WebCrypto AES-256-GCM and Master Password key wrapping. The current app also supports an RSA-wrapped recovery key handled by Cloud Functions. This is a recoverability feature with server-held recovery material; do **not** describe it as end-to-end encryption against the service operator. The earlier Android Keystore document is a design/compatibility audit only. Any device-local wrapper must remain separate from cloud sync and exported backups, and the existing password/recovery path must remain available.

## Operational constraints

- Keep Build #950 as the selected working baseline for this task.
- Do not modify `main` or `baseline/build-426`.
- Keep this work on `security/masvs-audit-build-950`; do not merge the separate V3.6.58 feature line or the abandoned train-animation branch.
- No production Firebase deployment, real-user data access, key rotation, password reset or notification broadcast is part of this phase.
- No runtime app changes are included in this first security-pipeline commit.

## External standards and tool references

- OWASP MASVS and control groups: https://mas.owasp.org/MASVS/
- OWASP MAS Testing Profiles (MAS-L1, MAS-L2, MAS-R, MAS-P): https://mas.owasp.org/Profiles/
- Firebase recommends Local Emulator Suite tests for automated Security Rules verification: https://firebase.google.com/docs/firestore/security/test-rules-emulator
- MobSF supports Android APK static and dynamic analysis: https://github.com/MobSF/Mobile-Security-Framework-MobSF
- Trivy filesystem scanning supports vulnerability, misconfiguration, secret and licence scanners: https://trivy.dev/docs/dev/target/filesystem/
