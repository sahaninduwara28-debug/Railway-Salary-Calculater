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


## MASVS control-group review

| Control group | Current evidence in Build #950 source | Initial status | Gap / next verification |
|---|---|---|---|
| MASVS-STORAGE | Master Password vault uses IndexedDB encrypted envelope; Release APK manifest verifier requires Android Auto Backup disabled; restore tests validate before replacing an existing vault. | Partial | Inventory every place salary/NIC/paysheet/attendance values can exist: WebView storage, logs, diagnostics, cache, exports and screenshots. Test on a physical Android device, including app data restore and reinstall boundaries. |
| MASVS-CRYPTO | Vault uses AES-256-GCM with 12-byte IVs; Master Password key wrapping uses PBKDF2-SHA-256 with 310,000 iterations; server recovery wrapping uses RSA-OAEP-SHA256. Cloud Functions AES-GCM tests validate key/IV/tag sizes and tamper rejection. | Partial | WebView data key is imported as extractable because the current password rewrap flow exports it. Android Keystore is design-audited but not integrated. Server-assisted recovery means this is not end-to-end encryption against the recovery-key operator. Keep the existing envelope compatible while evaluating a device-local wrapper. |
| MASVS-AUTH | Firebase Authentication; user backup reads/deletes are UID-scoped; writes require versioned UID-bound cloud consent; server-only recovery/token collections deny direct client access. | Partial | Manually verify all sign-in/MFA/recovery paths, OTP abuse/rate limits, admin callable authorization and account deletion on device. |
| MASVS-NETWORK | Firebase/Google service integrations are present; App Check and consent-related regression tests exist. | Partial | Capture and review runtime network behavior for the Android app and Cloud Functions. Verify HTTPS/TLS behavior, token handling, redirect destinations and absence of sensitive records in URLs/logs. No certificate-pinning claim is made. |
| MASVS-PLATFORM | Release APK verifier checks min SDK, `debuggable=false`, `allowBackup=false`, MainActivity entry point, exported-component allow-list and narrow Firebase callback URIs. Native patch enables `FLAG_SECURE` by default and reapplies the setting on lifecycle/rotation events. | CI-verified, device check pending | Confirm merged manifest and screen-capture behavior on the target TECNO KM7. Review WebView JavaScript-interface exposure and all exported intents with the final APK. |
| MASVS-CODE | Semgrep JavaScript/secret rules, npm production dependency audit, regression tests and manifest checks run in CI. | Partial | Trivy filesystem scan now runs for vulnerabilities, misconfigurations, secrets and licences. Audit #39 passed; the sanitized first-pass artifact is ready for triage. Keep it report-only until findings and false positives are reviewed, then enable carefully chosen blocking thresholds. |
| MASVS-RESILIENCE | MobSF static analysis and explicit manifest checks exist. | Not fully assessed | Static analysis does not establish runtime resilience. Decide whether MAS-R is in scope; run authorized dynamic checks on a test device and assess debug/tamper exposure without adding invasive root-detection behavior by default. |
| MASVS-PRIVACY | Explicit cloud-consent metadata is required by Firestore rules; Sally usage telemetry has a field allow-list excluding prompts, salary, attendance, NIC and paysheet content; recovery/token collections are server-only. | Partial | Review the full privacy notice against actual data flows, admin access, retention/deletion, Google/Firebase providers, AI provider consent and diagnostics exports. Validate user controls on device. |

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
| P1 | Review the Build #950 MobSF summary | Retrieve the exact sanitized summary artifact, classify each finding, and document disposition. Do not reuse Build #930 findings as if they were Build #950 results. |
| P1 | Trivy baseline | Added in Audit #39; report-only run passed and sanitized artifact uploaded. Review findings and false positives before adding CI gates. |
| P1 | MASVS storage inventory | Map data at rest, logs, screenshots, exports and backup paths; use synthetic records in tests. |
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
