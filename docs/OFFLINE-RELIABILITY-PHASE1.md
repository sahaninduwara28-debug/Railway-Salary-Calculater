# Salary Pro Ultimate — Phase 1 Offline Reliability

## Baseline and change boundary

- Source baseline: Build #950, V3.6.50.
- Baseline commit: `79a0622a49d0b171848115745d41b3635dbdcd84`.
- Work branch: `feature/phase1-offline-reliability-v3.6.51`.
- This phase does not modify `main`, `baseline/build-426`, Firebase data, Firestore rules or production deployments.
- Keep the existing Canvas-based salary chart. Chart.js was loaded from a CDN but no project JavaScript file used its API, so the unused request is removed rather than adding another library.

## Changes in Phase 1

1. Tailwind CSS v3.4.17 is a pinned build-time dependency. The app's utility CSS is generated locally into `www/tailwind.css`.
2. The app HTML loads the local stylesheet; the Tailwind Play CDN and Google Fonts CSS import are removed from the first-render path. Android/system fonts are used as fallbacks.
3. The Service Worker cache version is incremented. It precaches the generated stylesheet and Tailwind license notice.
4. Static app-shell assets use cache-first delivery. Navigation uses network-first with the cached app shell as offline fallback. Arbitrary same-origin GET responses are no longer cached by this handler.
5. A regression test verifies the local CSS build, required runtime-generated utility classes, removed core CDN dependencies and Service Worker manifest.
6. Android and public Hosting validation workflows build the local Tailwind CSS before packaging/copying `www`.
7. The Android workflow generates and commits the first `package-lock.json` on this isolated Phase 1 branch; later installs use `npm ci`.
8. The Security and Quality workflow includes an OSV-Scanner reusable workflow, pinned to the v2.8.0 release commit, and scans the generated npm lockfile. Existing `npm audit` and Semgrep checks remain.

## Build and test commands

```bash
npm install
npm run build:i18n
npm run build:offline-assets
npm run test:offline-assets
python3 scripts/check-inline-js.py
```

After the first lockfile is committed:

```bash
npm ci
```

## Known remaining network-dependent features

- Paysheet OCR still loads Tesseract.js from jsDelivr when the OCR feature is invoked. OCR is therefore not yet guaranteed offline; bundle the matching worker, WASM core and language data in a separate tested change.
- Firebase Authentication, Cloud Sync, App Check, Calendar integration, push notifications and optional Cloud AI require network access by design.
- The main salary/attendance UI and the local bundled CSS/i18n/runtime assets are expected to open from the installed app shell offline. A real Android airplane-mode test is still required before calling the whole app offline-verified.

## Acceptance checks before merge

- Android workflow completes all existing payroll, leave, security and notification regression suites.
- `test:offline-assets` passes and the generated CSS is included in the APK.
- OSV-Scanner and npm audit results are reviewed; no new high-severity dependency issue is accepted without disposition.
- Public Hosting validation includes `tailwind.css`, both license notices and the correct app HTML references.
- Install the QA APK on the target TECNO Android device; test cold start, dashboard, salary/OT/leave screens, Sinhala/English switch, and airplane-mode relaunch.
- Do not merge or publish a release until device QA is complete.
