# Sally AI V2 — Gemini Free Tier migration

This development branch remains isolated from `main`. Existing Offline Sally V1/V2 logic and its local action-confirmation flow are preserved.

## Privacy and operating rules

- Offline salary, overtime, attendance, leave, paysheet, profile, and payroll analysis stays on the device.
- Gemini Cloud AI is optional and OFF by default.
- Only a screened general-purpose question typed by the user is sent to Google through Firebase AI Logic.
- No salary, attendance, leave, paysheet, profile, or monthly summary is attached to a Gemini request.
- The client blocks common personal payroll/attendance terms, currency amounts, long numeric identifiers, email addresses, and authentication secrets from the Cloud AI path. Such questions must use Offline Sally.
- Gemini has no tools and cannot write, edit, delete, save, or schedule app data. Existing local action previews and confirmation flow remain separate.
- The Gemini model is `gemini-3.5-flash-lite`, selected for the Gemini Developer API no-billing tier. Free-tier quotas and Google data-use terms apply; Google may use free-tier prompts to improve its products.
- Privacy-safe usage counters contain only per-user/day request counts, success/error counts, latency, model and platform. They never contain prompts or responses. Admin sees aggregates only.
- Firebase AI Logic App Check is required. Android uses the native Capacitor App Check bridge; Web requires a reCAPTCHA Enterprise site key. Cloud AI remains unavailable until the relevant app is registered and App Check is initialized successfully.
- Firebase AI Monitoring remains OFF.

## Implementation notes

- Firebase JavaScript SDK is pinned to 11.10.0 in the CDN imports (AI Logic is available from 11.8.0).
- Added `@capacitor-firebase/app-check@7.5.0` for the existing Capacitor 7 project.
- `src/native-auth.js` exposes the native App Check plugin to the WebView.
- The Firebase JS SDK's `CustomProvider` bridges native App Check tokens to Firebase AI Logic on Capacitor.
- Removed the OpenAI callable and `OPENAI_API_KEY` secret reference. Gemini calls use Firebase AI Logic directly; no Cloud Functions deployment is needed for Gemini.
- Firestore rules restrict AI usage writes to each authenticated user's own `sallyAiUsage/{uid}/daily/{date}` path and allow only metadata fields. Admin read access is limited to the existing admin UID.
- The Admin Panel includes a Sally AI Analytics section with request totals, active users, average latency, errors, and a 14-day chart.

## Firebase Console steps still required

1. In Firebase Console > App Check, register the Android app with the Play Integrity provider and the SHA-256 signing certificate fingerprint used by the APK.
2. Register the Web app with reCAPTCHA Enterprise and set the resulting site key in local storage as `salaryProAppCheckSiteKey` for that browser. The site key is public; never use a secret key here.
3. Confirm Firebase AI Logic is enabled for the Gemini Developer API and that App Check enforcement remains enabled.
4. Keep Firebase on Spark. Do not link a Cloud Billing account for this configuration.

## Manual test checklist (not yet run)

1. Confirm Cloud AI toggle is OFF after a fresh install.
2. Confirm Sinhala and English Offline Sally salary/OT/leave/attendance questions still work without network.
3. Confirm personal salary/attendance/leave questions are blocked from the Gemini path.
4. Confirm a generic question is sent only after explicit Cloud AI opt-in and App Check is ready.
5. Confirm no request contains salary context, Firestore user state, profile details, or chat history.
6. Confirm AI usage writes contain only the allowed metadata fields and are rejected for another user's UID.
7. Confirm Admin Analytics shows aggregates without prompts, responses, or user salary data.
8. Test with Cloud AI OFF, App Check unavailable, network offline, and Gemini quota exceeded; Offline Sally must remain usable.
9. Test the Android build on a real device and verify the App Check provider before sharing any APK.

This code update is not deployed, APK-built, or runtime-tested. Keep the branch isolated until manual testing passes. Merge into `main` only after review and a successful APK test.
