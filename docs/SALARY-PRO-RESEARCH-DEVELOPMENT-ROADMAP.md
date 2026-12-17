# Salary Pro Ultimate — Research & Development Roadmap

**Roadmap version:** 1.0  
**Created:** 2026-12-17  
**Planning source:** Research & Security Deep Research screenshots supplied by the project owner, reconciled against the Master Project Context v2.4 and verified GitHub evidence available on 2026-12-17.  
**Status vocabulary:** Implemented / CI verified / Android device verified / Approved for integration are separate gates.

> This document is a development plan, not a claim that every listed technology is already installed. It introduces no application-code changes by itself. New libraries, migrations, AI APIs, or releases require separate review and testing.

---

## 1. Development rules

1. **Free-first:** Prefer open-source or free-tier tooling. Verify current limits, terms, retention and pricing before depending on any service. Do not introduce paid services without explaining the cost and receiving approval.
2. **Offline-first:** Salary, attendance, leave, duty and essential records must remain usable offline. Cloud AI, Firebase sync and online research are optional network-dependent capabilities and must not block core workflows.
3. **Privacy-first:** Use synthetic data for tests. Never send NICs, paysheets, employee identities, salary/OT values or private Railway records to third-party AI/OCR services without a specific, informed, optional consent flow.
4. **Preserve existing behavior:** Do not rewrite salary calculations, attendance/leave, OT, notifications, Calendar import, backup/restore, encryption, PIN/biometric App Lock, startup/auth, admin access or Sally simply to adopt a new tool.
5. **No guessed Railway rules:** Research engines and planners remain reference-only until every relevant rule is confirmed against an applicable official circular, scheme, grade, step, category and effective date.
6. **Branch discipline:** Keep work on isolated feature/document/QA branches. Never push to or rewrite `baseline/build-426`; do not treat `main` as the newest source. Do not merge the security V3.6.50 line wholesale into the integrated V3.6.58 line.
7. **No unapproved release:** A passing test, signed APK or uploaded artifact is not permission to publish a production release, deploy Firebase or send FCM notifications.
8. **Evidence discipline:** A code implementation, passing automated tests, signed APK build, artifact upload, physical-device installation, user/device QA and production approval are different milestones.

## 2. Verified project tracks and evidence at roadmap creation

### Integrated app development line

- Current integrated source reference: `fix/startup-v3.6.58-admin-preserved`, package version **3.6.58**, commit `aa03146cbb0f325ef7988299a3159e6f7859a2a4`.
- Last verified successful APK on that integrated line: Build **#919**, V3.6.58 Debug, Actions run `49805468802`.
- This is the preferred source line for future integrated feature work unless a fresh repository check shows a newer approved feature branch.
- The #919 artifact is CI evidence, not proof of physical-device QA. The latest user/device-confirmed installation in Master Context v2.4 is still Build #804 / V3.6.48.

### Isolated security and recovery line

- Security source branch: `security/masvs-audit-build-950`, commit `c9dce51b05bd01d04fe85ffedbf3d2e1750a5479`, package version **3.6.50**.
- Security and Quality Audit **#54**, run `50002904954`, completed successfully: all five jobs passed (Firestore Rules Emulator; critical regression tests; Semgrep; Trivy; dependency vulnerability baseline).
- Raw Recovery Manager: implemented on this security branch. Eight synthetic regression tests were recorded as passing in Audit #53's critical regression suite. The flow exports the exact raw text, requires the same exported file to be selected, verifies exact bytes and SHA-256, and requires typed `CLEAR`. Newer valid local app state is preserved; modified or changed unreadable data blocks cleanup. Exported `.txt` content is **not encrypted**.
- Separate Android Release-Test build branch: `release-test/v3.6.50-raw-recovery-build-950`.
  - Build **#958**, run `50067903264`, completed successfully; APK artifact ID `17122488341`.
  - Build **#959**, run `50067925358`, completed successfully; APK artifact ID `17124615630`.
  - Both uploaded `Salary-Pro-Android-Release-Test-V3.6.50`. Release publication and FCM notification steps were skipped.
- These builds make physical-device testing possible; they do not show that either APK has been installed or tested on the TECNO KM7 yet.
- Keep the V3.6.50 security branch separate from the V3.6.58 integrated line. Review individual changes and cherry-pick only when justified by compatibility and tests.

### Protected refs

- `baseline/build-426` remains `891186ebd4de59e12d531b33bfb7e105fd43fd87`; immutable by project policy.
- `main` remains `3e16d5eab8a2eca82b52be230fa9ca6044fd7a7e`; do not assume it is the active development source.
- This roadmap is stored on a documentation-only branch based on the integrated V3.6.58 source. It does not change app source or those protected refs.

## 3. Status key

| Status | Meaning |
|---|---|
| **Implemented** | Relevant source or capability exists in a known development line. |
| **CI verified** | Automated checks for the specific behavior passed on the cited source/commit. |
| **Device verification pending** | Real Android installation/use has not yet been confirmed. |
| **Research only** | Compatibility, model/API availability, privacy, size, performance or terms still need investigation; no implementation claim. |
| **Not implemented / not verified** | No current evidence confirms the capability is integrated. |
| **Approval gate** | Must not be enabled, migrated, merged or released until explicit review/approval. |

A component may have more than one status. For example, Raw Recovery is implemented and CI-tested, but Android-device verification is still pending.

## 4. Unified priority roadmap

### Priority 1 — Security & Protection Upgrade

**Goal:** Close the remaining gaps between app-level controls, encrypted storage, native Android protections and a repeatable mobile security review.

| Item | Current evidence/status | Next action |
|---|---|---|
| OWASP MASVS-aligned assessment | Security assessment/checklist work exists on the security branch; not a formal OWASP certification. | Maintain a control-to-evidence matrix. Re-check changed controls on every security-sensitive release candidate. |
| Semgrep | Implemented in security audit workflow; Audit #54 passed. | Keep scanning relevant source and review new findings rather than suppressing them blindly. |
| Trivy | Implemented as report-only filesystem/security baseline; Audit #54 passed. | Review dependency, configuration and secret findings. Treat baseline changes as review items. |
| MobSF | Build #950's signed Release-Test APK was scanned; report summary records score 54, six warnings and one secure finding. | Review each warning (including minSdk 26 and exported dependency components) with compatibility evidence. Do not treat the score as release approval. Re-scan a new signed QA APK after changes. |
| GitHub CodeQL | Integration not verified in the inspected evidence. | Check repository support/workflow status; add only if it provides a useful free scan and does not replace current tests. |
| Raw Recovery Manager | Implemented on security branch; eight synthetic regression cases passed in the preceding critical test run; Audit #54 passed. | Install Release-Test APK on TECNO KM7. Test download destination, file picker, exact-file verification, cancel/back paths and cleanup using synthetic data only. |
| Android permissions / secure surface | Existing native security and FLAG_SECURE tests are in the security workflow. | Confirm permission and screen-capture behavior on actual Android OS/device; do not equate CI with device verification. |

**Exit criteria:** security regression suite passes; static/dependency scans reviewed; MobSF findings triaged; Android device test recorded; no regression to sign-in, calendar, notifications, accessibility or existing app data.

### Priority 2 — Smart Automated Testing

**Goal:** Catch calculation, UI, offline and migration regressions before APK builds reach the device.

| Item | Current evidence/status | Next action |
|---|---|---|
| Existing Node/Python regression suite | Extensive app-specific tests already run in CI, including salary, payroll settings, NIC, calendar, backup, vault, startup, bilingual UI, notification and Sally areas. | Preserve tests and require them for relevant changes. |
| fast-check property-based tests | Adoption not verified. | Pilot on pure calculation functions using synthetic inputs: OT rounding, date boundaries, leave balances, NIC parsing and salary invariants. Do not replace known example-based tests. |
| Playwright UI tests | Full integration not verified. | Pilot smoke tests for login/onboarding, Dashboard, Sinhala/English switching, profile form, export and settings. Test Android WebView-compatible behavior separately. |
| Offline and upgrade testing | Existing offline-first startup tests are present. | Add upgrade-path tests across service-worker/cache versions, missing assets, interrupted network and app resume. |
| Regression data | Use synthetic fixtures only. | Add edge cases and property invariants; never embed real employee paysheets, NICs or salary records. |

**Exit criteria:** deterministic CI runs, useful failure reports, stable fixtures, no leakage of personal data, and Android/manual checks for WebView-only behavior.

### Priority 3 — Advanced Encryption & Local Database

**Goal:** Improve key protection and storage resilience without risking existing salary/attendance records.

| Item | Current evidence/status | Next action |
|---|---|---|
| Existing Master Password Vault | AES-256-GCM encrypted vault exists in a separate development implementation; key wrapping uses PBKDF2-SHA-256. It is not hardware-isolated. | Keep existing vault tests and document the boundary between App Lock and encryption. |
| Android Keystore | Design/audit work only; full integration not verified. | Design a native bridge and threat model first. Confirm backup, restore, biometric change, device migration and key invalidation behavior. |
| Hardware-backed key support | Not verified. | Detect actual device capability; provide a safe software-backed fallback without claiming hardware protection. |
| SQLCipher / encrypted SQLite | Not integrated in the verified source context. | Conduct a small, isolated feasibility prototype. Compare app size, plugin compatibility, offline performance, maintenance and free licensing. |
| LocalStorage-to-database migration | Not authorised or implemented by this roadmap. | Do not migrate production user data until export/backup, idempotent migration, rollback, corruption recovery and device upgrade tests pass. |

**Exit criteria:** written threat model, reproducible key lifecycle, tested backup/restore and migration rollback, no plaintext cloud upload path, and explicit approval before any data migration.

### Priority 4 — Sally Offline Intelligence

**Goal:** Provide useful offline assistance while preserving privacy, predictable performance and the current online Sally behavior.

| Item | Current evidence/status | Next action |
|---|---|---|
| Existing Sally online assistant | Gemini-integrated cloud assistant and privacy/App Check controls exist in development. | Preserve consent, App Check, cancellation, rate limits and private-data boundaries. |
| Gemini Nano / ML Kit GenAI | Research only; availability and supported-device/API requirements are not established for the target TECNO KM7. | Verify official current documentation, device/OS compatibility, download size, language coverage, licensing, API status and offline behavior before prototyping. |
| ONNX Runtime Web | Research only; integration not verified. | Prototype a small non-sensitive model in an isolated demo; measure CPU/RAM/bundle size and WebView/WASM compatibility. |
| Transformers.js | Research only; integration not verified. | Compare model download/storage size, offline caching, language quality, CPU/GPU support and device memory. |
| Offline knowledge search | Concept only. | Build an offline, read-only search over vetted public Railway reference documents with clear source/date citations. Keep it separate from payroll calculations. |

**Safety rules:** no upload of NIC, salary, paysheet, leave or attendance records to AI services by default; no invented Railway policy answers; no automatic modification of employee records; clearly label offline model limitations and source freshness.

**Exit criteria:** target-device benchmark, offline re-launch test, privacy review, user-visible model/source indicator, and explicit opt-in for any cloud fallback.

### Priority 5 — Advanced Paysheet OCR

**Goal:** Improve extraction accuracy without silently changing payroll data.

| Item | Current evidence/status | Next action |
|---|---|---|
| Tesseract.js | Existing paysheet OCR capability. OCR output must remain editable/user-confirmed. | Establish a synthetic benchmark for Sinhala/English paysheet layouts, rotations, blur and low contrast. |
| Google ML Kit Text Recognition | Candidate comparison only; integration not verified. | Check current Android SDK/language/script support, on-device model availability, download behavior, license and offline operation. |
| Field extraction | Not certified as payroll-grade. | Compare extracted fields with user-entered values; show confidence/uncertainty and require confirmation. |
| Paysheet-to-salary reconciliation | Read-only audit concept exists. | Keep findings advisory; never auto-correct salary, OT or deductions from OCR alone. |

**Exit criteria:** benchmark results by field/layout, tested offline behavior, editable corrections, safe failure path and explicit user confirmation before saving.

### Priority 6 — Translation Engine & Sinhala/English Quality

**Goal:** Consistent Sinhala/English UI with no freeze, stale text, lost values or broken accessibility labels.

- i18next offline bilingual engine is present in the V3.6.52+ development lineage.
- Keep translation dictionaries, interpolation and key parity tests under CI.
- Verify Sinhala↔English switching in both directions, including dynamically rendered Sally content, profile, paysheet, security center, sync, diagnostics, calendar, duty roster, research pages, dialogs, placeholders and ARIA/title labels.
- Google ML Kit Translation is optional research only. Do not add it merely to translate fixed UI strings already covered by offline dictionaries.
- Preserve English source terms for technical Railway vocabulary where a stable Sinhala equivalent could be misleading.
- Investigate the previously reported Sinhala-toggle freeze as a high-priority device regression until the latest target APK is manually verified.

**Exit criteria:** no freeze across repeated language switches, no missing keys, no corrupted input/value state and successful Android-device visual checks.

### Priority 7 — Firebase Cloud Sync Reliability & Free-Tier Governance

**Goal:** Keep cloud backup safe, user-scoped, consent-based and resilient to connectivity or quota limits.

- Firebase Authentication, Firestore, App Check and Cloud Messaging integrations exist in the project.
- Encrypted Cloud Sync gating and rules-emulator coverage have been implemented in the separate security line; Audit #54's Firestore emulator job passed.
- Preserve per-user access boundaries; users must never read another user's salary, attendance or backup data.
- Keep Vault-OFF plaintext cloud uploads blocked; encrypted vault upload only when the required vault and consent conditions are met.
- Review offline queues, retry/backoff, duplicate writes, sync conflict resolution, last-successful-sync indicators and storage limits.
- Re-check official current Firebase quotas/pricing before relying on a free tier; do not hard-code old quota numbers into product claims.
- Do not deploy Firestore rules, Cloud Functions, Firebase Hosting or production settings as part of roadmap documentation.

**Exit criteria:** emulator tests, offline/reconnect tests, duplicate/conflict tests, consent tests and documented quota monitoring; no production deployment without approval.

### Priority 8 — App Performance, Stability & Offline Packaging

**Goal:** Keep the app responsive on the actual target Android device, including Sinhala UI and offline use.

- Measure cold/warm startup, memory use, UI responsiveness, language switching, calendar imports, Sally streaming/cancel, OCR and large local record sets.
- Keep app shell assets and essential screens available offline; test service-worker cache updates and rollback.
- Evaluate Workbox only if the existing cache implementation has a demonstrated gap. Do not add a second caching system without a migration plan.
- Test interrupted network, process death, Android resume, low storage, large exports and restoration.
- Verify the app does not freeze after repeated interactions or background/foreground transitions.

**Exit criteria:** repeatable measurements on target hardware, no critical freeze/data loss, and successful offline launch and core-record access.

## 5. Shared delivery gates — required for every roadmap item

Every feature must move through these gates in order. A later gate must never be inferred from an earlier one.

1. **Research & design:** confirm official documentation, compatibility, privacy, free-tier/licensing and threat model.
2. **Isolated implementation:** use a feature branch or standalone lab; avoid the protected baseline and unrelated app modules.
3. **Synthetic tests:** unit, negative, boundary, corruption, offline and migration tests as appropriate.
4. **CI verification:** required regression and security workflows pass on the exact commit intended for QA.
5. **Android QA build:** build and upload a clearly labelled Debug or Release-Test APK; do not publish it as production.
6. **Physical-device verification:** install on the target device; record OS/device, app version, test steps, results, screenshots/logs and data-preservation checks.
7. **Integration review:** compare with the latest integrated feature branch and cherry-pick only the reviewed changes required.
8. **Owner approval:** obtain explicit approval before production deployment, database migration, public release or FCM broadcast.

## 6. Immediate execution order

1. Install and manually test Raw Recovery Manager using a synthetic recovery payload on TECNO KM7. Verify export path, file selection, exact verification, CLEAR confirmation, preservation of valid data and safe rejection of modified files.
2. Record the test result against Build #959 / artifact ID `17124615630`. Do not use real employee or payroll data in this test.
3. Review Build #950 MobSF warnings and current native key-storage design; do not change minSdk or OAuth callback behavior without compatibility testing.
4. Start Priority 2 with a small fast-check pilot for pure salary/OT/date/leave functions on the integrated V3.6.58 line.
5. Continue remaining priorities one isolated capability at a time; do not begin SQLCipher migration or Offline AI integration before feasibility and privacy review.

## 7. Useful evidence links

- Integrated V3.6.58 branch: https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/tree/fix/startup-v3.6.58-admin-preserved
- Integrated Build #919: https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/49805468802
- Security branch commit: https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/commit/c9dce51b05bd01d04fe85ffedbf3d2e1750a5479
- Security and Quality Audit #54: https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/50002904954
- Raw Recovery Release-Test Build #958: https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/50067903264
- Raw Recovery Release-Test Build #959: https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/50067925358
- Raw Recovery QA branch: https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/tree/release-test/v3.6.50-raw-recovery-build-950
- Immutable baseline commit: https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/commit/891186ebd4de59e12d531b33bfb7e105fd43fd87

---

**Roadmap governance:** update this document only when there is new source, CI, APK or device evidence. Keep a dated change log and never mark an item “complete” solely because it appears in a research proposal or a passing unrelated workflow.
