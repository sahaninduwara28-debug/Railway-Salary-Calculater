# Sally AI V2 — Gemini Developer API + Hybrid On-device ML

This development branch remains isolated from `main`. Offline Sally and the local action-confirmation flow remain separate from optional Gemini Cloud AI.

## Privacy and operating rules

- Offline salary, overtime, attendance, leave, paysheet, profile, and payroll analysis stays on the device.
- Gemini Cloud AI is optional and OFF by default.
- The user must turn on the Cloud AI toggle and accept the consent prompt before using it.
- Only the screened general-purpose question typed by the user is sent to Gemini through Firebase AI Logic. No salary, attendance, leave, paysheet, profile, monthly summary, app state, or chat history is attached.
- The client blocks common personal payroll/attendance terms, currency amounts, long numeric identifiers, email addresses, and authentication secrets from the Cloud AI path. Such questions must use Offline Sally.
- Gemini is initialized through the Firebase JavaScript AI Logic SDK using the Gemini Developer API backend. No Gemini API key is placed in HTML, JavaScript, local storage, or GitHub.
- Firebase App Check is required before a cloud request is attempted. The Android app uses the existing Capacitor Firebase App Check bridge, which obtains native App Check tokens. The Android app must be registered with Play Integrity in Firebase App Check.
- A Firebase Auth user must be signed in and explicitly consent before Gemini Cloud AI is used.
- The model receives only the screened question and a fixed system instruction. It has no tools and cannot write, edit, delete, save, or schedule app data. Existing local action previews and confirmation flow remain separate.
- Offline Sally remains available when Cloud AI is disabled, unavailable, rate-limited, or offline.
- Gemini Developer API has a no-cost tier subject to Google's current quotas, eligibility, and model availability. It is not an unlimited service; check the Firebase AI Logic quota and usage pages before wider release.
- Sally usage analytics store aggregate request counts, success/failure counts, latency, model and platform only. No prompts or responses are stored by the analytics code. These metrics are client-reported and are not billing records.

## Implementation notes

- Frontend: `www/index.html` initializes Firebase AI Logic from the Firebase JS SDK and calls the `gemini-3.6-flash` model.
- Backend path: Firebase AI Logic proxies requests and validates Firebase App Check; this feature does not require the project's Cloud Functions or an OpenAI API key.
- Android App Check: `@capacitor-firebase/app-check` is already present in the app dependencies. The existing native custom provider bridge is reused.
- Web browser fallback requires a registered Web App Check provider and configured reCAPTCHA Enterprise site key. The main supported target for this setup is the Android APK.
- Firestore: `firestore.rules` permits the signed-in user to write only their own aggregate daily AI metrics. The Admin Dashboard reads daily metrics through its admin-only collection-group rule.
- Model: `gemini-3.6-flash` (confirm current availability and quotas in Firebase AI Logic before release).
- Firebase Functions remain separate for existing vault recovery and Google Calendar features. Do not deploy or enable paid Functions just to use Gemini AI Logic.

## Deployment and test status

Code changes are committed to `feature/sally-ai-v2` only. They have not been merged into `main`, deployed to Firebase, built into an APK, or runtime-tested on a device.

1. Confirm Firebase AI Logic shows Gemini Developer API enabled.
2. Confirm Firebase App Check > Apps shows the Android Salary Pro app registered with Play Integrity.
3. Confirm Firebase App Check > APIs shows Firebase AI Logic as enforced.
4. Build the Android APK from this branch and install it on the test phone.
5. Sign in to Salary Pro, open Sally, enable Gemini Cloud AI and accept the consent prompt.
6. Test a harmless general question in Sinhala and English.
7. Test that salary, attendance, leave, account identifiers, email addresses and secrets are blocked from the cloud path and continue to use Offline Sally.
8. Test that Gemini Cloud AI OFF, no network, signed-out state, and App Check failures do not disable Offline Sally.
9. Confirm daily metrics appear in the Admin Dashboard without storing prompts or replies.
10. Confirm no API key or secret was added to the client bundle or repository.

## Hybrid Machine Learning V1 — on-device

- Learning mode: **Hybrid**.
- Enabled local ML features: salary forecasting, work-pattern analysis, anomaly detection, smart recommendations, and feedback learning.
- Salary forecasting uses up to the six latest saved monthly salary snapshots and a simple local linear trend. It requires at least three snapshots and reports an indicative range/confidence; it is not a guaranteed payroll result.
- Work-pattern analysis summarizes saved attendance records by weekday and monthly OT hours.
- Anomaly checks compare the selected month's live net estimate and OT hours against at least three other saved monthly salary snapshots. Robust median/MAD thresholds are used; alerts are warnings, not proof of a payroll error.
- Smart recommendations are generated locally from existing entries, leave calculations, OT, and snapshot coverage.
- 👍/👎 feedback is stored as aggregate counts in `state.sallyLearning`, which follows the app's existing persistence/encrypted-vault path. No raw question, chat text, or salary feature vector is stored by this learning layer.
- Feedback tunes anomaly sensitivity within bounded limits: repeated negative feedback makes alerts more conservative; positive feedback makes them slightly more sensitive.
- All ML calculations read existing local app state. They do not call Gemini and do not transmit salary, attendance, leave, or paysheet data.

## Verification

- Inline JavaScript syntax parsing passed after the Gemini SDK integration.
- Static checks confirm the Firebase AI Logic SDK import and `gemini-3.6-flash` model configuration are present.
- Static checks confirm the old OpenAI Cloud AI labels and callable reference were removed from the app HTML.
- Runtime Gemini request, Play Integrity token flow, Firestore metric writes, and Android APK build still require device testing.
- Keep the branch isolated until manual testing passes. Merge into `main` only after review and a successful APK test.
