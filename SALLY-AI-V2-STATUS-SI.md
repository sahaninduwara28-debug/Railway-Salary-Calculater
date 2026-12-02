# Sally AI V2 — Optional OpenAI Cloud AI

This development branch remains isolated from `main`. Offline Sally and the local action-confirmation flow remain separate from Cloud AI.

## Privacy and operating rules

- Offline salary, overtime, attendance, leave, paysheet, profile, and payroll analysis stays on the device.
- OpenAI Cloud AI is optional and OFF by default.
- The user must turn on the Cloud AI toggle and accept the consent prompt before using it.
- Only the screened general-purpose question typed by the user is sent to the authenticated Firebase callable. No salary, attendance, leave, paysheet, profile, monthly summary, app state, or chat history is attached.
- The client blocks common personal payroll/attendance terms, currency amounts, long numeric identifiers, email addresses, and authentication secrets from the Cloud AI path. Such questions must use Offline Sally.
- The callable requires Firebase Authentication, an explicit consent flag, and a question of at most 1,000 characters.
- Server-side rate limit: 10 calls per authenticated user per 10-minute window.
- The OpenAI API key is stored only in Firebase Secret Manager as `OPENAI_API_KEY`. It must never be placed in HTML, JavaScript, local storage, or GitHub.
- Requests use the OpenAI Responses API with `store: false`. This disables Responses API storage for the request; OpenAI API data controls and any applicable abuse-monitoring retention still apply.
- Prompts and model replies are not written to Firestore or application logs. The rate-limit record stores only a per-user window start and request count.
- The model has no tools and cannot write, edit, delete, save, or schedule app data. Existing local action previews and confirmation flow remain separate.
- Offline Sally remains available when Cloud AI is disabled, unavailable, rate-limited, or offline.
- OpenAI API usage is billed separately from a ChatGPT subscription. Check the OpenAI API project billing and usage limits before enabling this for other users.

## Implementation notes

- Frontend: `www/index.html` calls the authenticated `sallyCloudReply` Firebase callable.
- Backend: `functions/index.js` stores the OpenAI key as a Firebase Secret Manager secret and calls `https://api.openai.com/v1/responses`.
- Model: `gpt-5.5` (verify project access and usage limits before production).
- Firebase Functions runtime: Node.js 22.
- The previous direct Gemini/Firebase AI Logic client call has been removed from Sally Cloud AI.

## Deployment steps (not yet performed)

1. Select the Firebase project for this repository.
2. Set the secret securely from Cloud Shell or a trusted terminal:
   `firebase functions:secrets:set OPENAI_API_KEY`
   Paste the API key only into the secure CLI prompt. Never paste it into ChatGPT, source files, or GitHub.
3. Deploy the callable:
   `firebase deploy --only functions:sallyCloudReply`
4. Confirm the deployed function is available and the app is signed in to the same Firebase project.
5. Enable the Cloud AI toggle in Sally and accept the consent prompt to test a non-personal general question.

## Manual test checklist (not yet run)

1. Confirm Cloud AI toggle is OFF by default.
2. Confirm Sinhala and English Offline Sally salary/OT/leave/attendance questions still work without network.
3. Confirm personal salary/attendance/leave questions are blocked from the Cloud AI path.
4. Confirm general questions work only after opt-in and Firebase sign-in.
5. Confirm the browser/app request sends only the question and consent flag, not app records or chat history.
6. Confirm the API key is configured as a Firebase secret and is absent from client files and Git history.
7. Confirm the callable rejects unauthenticated calls, missing consent, empty/overlong questions, and requests beyond the rate limit.
8. Confirm OpenAI requests use `store: false` and no prompt/reply is written to Firestore or logs.
9. Confirm Cloud AI OFF, network offline, missing secret, and API quota errors do not disable Offline Sally.
10. Build and test the Android APK on a real device before sharing it.

This code update is not deployed, APK-built, or runtime-tested. Keep the branch isolated until manual testing passes. Merge into `main` only after review and a successful APK test.

## Hybrid Machine Learning V1 — implemented on feature branch

- Learning mode: **Hybrid**.
- Enabled local ML features: salary forecasting, work-pattern analysis, anomaly detection, smart recommendations, and feedback learning.
- Salary forecasting uses up to the six latest saved monthly salary snapshots and a simple local linear trend. It requires at least three snapshots and reports an indicative range/confidence; it is not a guaranteed payroll result.
- Work-pattern analysis summarizes saved attendance records by weekday and monthly OT hours.
- Anomaly checks compare the selected month's live net estimate and OT hours against at least three other saved monthly salary snapshots. Robust median/MAD thresholds are used; alerts are warnings, not proof of a payroll error.
- Smart recommendations are generated locally from existing entries, leave calculations, OT, and snapshot coverage.
- 👍/👎 feedback is stored as aggregate counts in state.sallyLearning, which follows the app's existing persistence/encrypted-vault path. No raw question, chat text, or salary feature vector is stored by this learning layer.
- Feedback tunes anomaly sensitivity within bounded limits: repeated negative feedback makes alerts more conservative; positive feedback makes them slightly more sensitive.
- All ML calculations read existing local app state. They do not call the OpenAI Cloud AI function and do not transmit salary, attendance, leave, or paysheet data.
- The Sally UI now includes direct controls for all five ML features and states that the learning is on-device.

## ML verification status

- Inline JavaScript syntax parsing passed after the implementation.
- Code-path review confirms ML intents are handled before the optional Cloud AI fallback.
- Runtime behaviour, real-data accuracy, Android APK build, encrypted-vault persistence, and device performance have **not** yet been tested. These require manual testing with representative data on the app/device.
- Keep this implementation on feature/sally-ai-v2. Do not merge into main until the manual test checklist passes and the user approves.
