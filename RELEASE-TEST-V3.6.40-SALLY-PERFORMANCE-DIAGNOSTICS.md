# Salary Pro V3.6.40 — Sally performance diagnostics release test

This is an isolated release-test branch based on the V3.6.39 candidate. It preserves the existing offline-first and privacy boundaries while improving local diagnostics for Sally AI:

- Preserve approved model, phase, categorized error, first-token and duration metadata in the local diagnostics allowlist.
- Record separate App Check, Primary Gemini and Flash Lite durations, plus end-to-end request duration.
- Record user Stop and Clear Chat cancellation phase, elapsed time and whether partial response text existed.
- Never record prompts, model response text, payroll records, attendance records or authentication secrets.

The protected `baseline/build-426` branch and `main` are not modified. This is a test-only build; no production release or FCM notification is intended.
