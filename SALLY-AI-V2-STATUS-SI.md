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
