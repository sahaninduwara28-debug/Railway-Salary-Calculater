# Sally Experience Upgrade — V3.6.34

Base: Build #647, V3.6.33, commit \`2b7872a92ec307432914847cc4fe2cc637b07a8d\`.

Development branch: \`feature/continue-from-build-647\`.

## Scope

- Rework Sally into a chat-first mobile layout. Keep the existing cloud consent, Wikipedia research consent, local knowledge memory, Hybrid ML controls, voice input/output and conversation clear behavior.
- Move optional tools and privacy settings into a collapsible tools panel so the chat is visible sooner.
- Stream Firebase AI Logic responses where the installed SDK/model supports \`generateContentStream\`; retain the existing \`generateContent\` fallback for compatibility.
- Keep the primary Gemini model, Flash Lite fallback, retry behavior, App Check requirement and personal-question screen.
- Add a Stop control for in-flight Cloud AI responses and auto-size the message composer.
- Add local Paysheet Audit: compare saved paysheet values against Salary Pro's current local calculation. It is read-only and warns users to verify against the official paysheet.
- Add local OT Payout Status: show saved OT hours, estimated amount, expected payout month and the manually recorded paid flag. It does not change payment state.

## Privacy and safety

- Cloud AI receives only the screened general question after explicit opt-in. No payroll records or app state are added to the cloud prompt.
- Firebase App Check remains mandatory for Cloud AI. No debug provider or attestation bypass is added.
- Paysheet Audit and OT Payout Status run locally against the already-saved app state.
- Existing record changes and reminders still require the existing confirmation flow.

## Automated regression checks

Run \`node scripts/test-sally-experience-v3.6.34.js\` alongside existing Sally App Check, month parser, knowledge-memory and cloud-consent tests.

## Device QA checklist

1. Install the signed Release-Test APK over the existing installation; do not uninstall or clear app storage.
2. Open Sally on a phone and verify chat appears before the optional tools panel.
3. Expand Tools, Privacy & Learning and verify Cloud AI and Internet Research remain off unless previously consented.
4. Send a general question with Cloud AI enabled; verify the response appears progressively and the Flash Lite fallback remains available.
5. Start a longer general question and press Stop; confirm the response stops without an error notification.
6. Send Sinhala and English prompts and check the message box grows to multiple lines.
7. Save a paysheet with Basic, COLA, incentive, OT, Bata, EPF, deductions and Net values. Ask “paysheet audit” and verify the comparison uses that month's local Salary Pro calculation.
8. Ask “OT payout status” and verify it reports hours, amount, expected payout month and the current manually recorded paid status without changing it.
9. Verify voice input/output, Wikipedia research, saved knowledge, salary forecast, work-pattern analysis, anomaly check, recommendations, learning feedback, entry confirmation and reminders.
10. Recheck salary, attendance, leave, paysheets, App Lock, backup/restore, notifications and offline startup.
