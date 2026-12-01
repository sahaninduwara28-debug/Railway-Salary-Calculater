# Sally AI V2 — Development Branch

This branch is an isolated continuation of the existing Sally V1 assistant from
`test/android-startup-without-calendar-bridge`. It does not change `main`.

## Current implementation

- Sinhala/English intent-based assistant for Salary Pro records.
- On-device salary, overtime, leave, attendance, and month comparison answers.
- Voice input/output using the installed Capacitor speech plugins where supported.
- Navigation to existing Salary Pro sections.
- Confirm-before-write flow for attendance/OT entries, salary snapshots, and reminders.
- Explicit voice-service consent before microphone recognition.
- New Clear Conversation control. Clearing also cancels pending actions and stops speech output.
- Pending write confirmations expire after two minutes.
- Validation for action dates and OT hours (0 < hours <= 24).

## Privacy boundary

The current Sally implementation is an on-device, rule-based assistant. It does not send salary records
to an online generative AI provider. Voice recognition may use the device/browser speech service after
the user grants consent; this is separate from local salary analysis.

Do not describe this build as a cloud LLM assistant. An optional online AI mode needs a separate,
explicit opt-in, a secure server-side provider key, minimal context sharing, and server-side
authorization/rate limits. Never place provider API keys in the HTML, JavaScript bundle, or app storage.

## Manual test checklist

1. Open Sally and ask for current-month salary, OT, leave, and attendance summaries.
2. Ask for a comparison with the previous month.
3. Test Sinhala and English input separately.
4. Toggle voice output and test microphone consent/denial paths.
5. Request an OT entry with valid hours; verify the preview and cancel path.
6. Confirm an OT entry; verify it appears once in Attendance and survives app reload.
7. Try invalid OT hours (0, negative, and greater than 24); no write should occur.
8. Leave a confirmation open for more than two minutes; confirm it expires without a write.
9. Clear the conversation while an action is pending; verify the action cannot later execute.
10. Test reminders with notification permission granted and denied.
11. Repeat tests offline to verify local salary analysis remains available.

## Merge policy

Keep this branch isolated until Android startup, Sinhala UI, vault unlock, voice, notifications,
and all action-confirmation tests pass. Merge into `main` only after review and a successful APK test.


## Optional Cloud AI foundation (added in this iteration)

- Added authenticated Firebase callable `sallyCloudReply` using the OpenAI Responses API.
- Cloud mode is off by default and requires an explicit in-app consent confirmation.
- The client sends only the question plus an allow-listed current-month summary: net salary, OT hours, record count, and leave counts.
- The callable does not read user salary documents from Firestore and does not persist prompts or responses.
- Server-side per-user limit: 10 requests per 10 minutes. Input length is capped at 1,000 characters.
- Provider API key is read from Firebase Secret Manager (`OPENAI_API_KEY`); it must never be added to the app bundle.
- Cloud AI can only answer; it has no tools to change app data. Existing local action previews and confirmation flow remain separate.
- The user can disable Cloud AI at any time; Offline Sally remains the default fallback.

### Deployment still required

1. Create an OpenAI project API key named `Salary Pro Sally Cloud AI` using the secure key setup flow.
2. In the repository's Firebase project, run `firebase functions:secrets:set OPENAI_API_KEY` and paste the key at the secure prompt (never commit it or paste it into `www/index.html`).
3. Deploy with `firebase deploy --only functions:sallyCloudReply` (or deploy all Functions if the CLI/project setup requires it).
4. Confirm the OpenAI API project has billing/usage enabled and set a small spending limit.
5. Test with an authenticated account; confirm the app works with Cloud AI off and while offline.
6. Review privacy wording and applicable consent requirements before public release.

This is an implementation foundation only. It has not been deployed, API-key configured, APK-built, or runtime-tested.
