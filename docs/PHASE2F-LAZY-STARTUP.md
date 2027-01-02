# Phase 2F — Lazy Loading & Startup Main-thread Optimization

## Evidence from Build #1529
- First Contentful Paint: 1,064 ms; app state ready: 1,119.6 ms.
- `startApp()`: 769.9 ms; `completeAppStartup()`: 493.5 ms.
- Nine Long Tasks, maximum 2,303 ms; 46 Long Animation Frames, maximum 2,319.1 ms.
- A Long Animation Frame of about 2.3 seconds was attributed to a Blob-backed JavaScript module load. Source inspection traced this to the compressed Railway Research core, which was being fetched, decompressed and evaluated from the eager profile integration on every app launch.
- Profile integration also loaded the canonical Railway reference database during startup although it is only needed when the user opens Profile.
- Firebase imported the AI SDK and constructed Gemini models during general Firebase initialization; the AI SDK import reached about 2.4 seconds.
- Firebase App Check / Play Integrity initialization took about 5.27 seconds and happened before the Auth state listener was registered, delaying restoration of the existing sign-in state.
- The encrypted Vault's IndexedDB envelope check is security-critical and must remain in front of the local app UI.

## Changes
- Introduce a small, URL-deduplicated lazy-module loader.
- Remove optional Profile, Railway Salary Reference, Roadmap pages, Holiday Calendar, Sally auto-learning, Duty Roster, Salary Live Tracker and Railway OT Advisor scripts from the eager script chain.
- Load each optional module on the first visit to its corresponding view. Load the More roadmap pages after a short idle delay.
- Keep all optional scripts and data in the Service Worker app shell so first-use loading also works offline after installation.
- Remove eager Railway Research loading from Profile initialization.
- Turn the compressed Railway Research module into a single-flight explicit loader. Sally loads its small bridge on first use and decompresses/evaluates the large read-only core only for a matching Railway policy/research question.
- Expose a Profile integration readiness promise; profile save flows wait for the canonical Railway dropdown data before capturing extended fields.
- Defer Firebase startup to an idle/timeout task after local UI readiness.
- Restore Firebase Auth state and register its listener before waiting for App Check / Play Integrity. Cloud Functions and Firestore sync wait for App Check readiness before making network requests.
- Remove the Firebase AI SDK import and Gemini model creation from general startup. Build the AI SDK/models only after an eligible, non-private Sally Cloud AI request passes the existing App Check/privacy gates.
- Preserve a shared Firebase initialization promise so simultaneous login, sync and Sally requests do not create duplicate SDK instances.
- Keep the encrypted Vault IndexedDB integrity/envelope check at the beginning of startup; no vault check is skipped or weakened.

## Safety boundaries
- Salary, Basic/240 OT classification, OT rates, attendance, leave, Paysheet OCR/reconciliation and payroll calculations are not intentionally changed.
- No local salary, attendance, profile or user message data is sent to new services or captured for performance telemetry.
- Cloud AI continues to reject private salary/attendance/account questions before Gemini is imported.
- App Check readiness remains required before Firestore cloud synchronization, Cloud Functions and Gemini Cloud AI operations.
- All optional feature files stay in the offline app shell; lazy loading changes execution timing, not feature availability.
- The Vault's IndexedDB security check remains a required first-startup step.

## Validation
- `npm run test:phase2f-lazy-startup`
- Existing offline-startup, offline-assets, Railway Research, i18n, Smart Rendering, Phase 2C/2D/2E, salary/OT and Firestore regression suites.
- All ten Sally E5 model download, checksum, inference, runtime, Worker and final APK verification gates remain enabled in Android CI.
