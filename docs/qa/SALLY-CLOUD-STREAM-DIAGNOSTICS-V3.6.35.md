# Sally Cloud Stream Diagnostics — V3.6.35

Base: Build #655, V3.6.34 Release-Test, commit 247437a6967a006e9613db7b2a67db59544cec33.

Branch: release-test/v3.6.35-sally-cloud-diagnostics-r1.

## Goal

Capture why Primary Gemini falls back to Flash Lite without changing the existing model selection, timeout values, App Check, consent flow or privacy boundary.

## New local diagnostics

- sally.cloud.primary.succeeded: primary-model request duration and first-token latency.
- sally.cloud.primary.failed: normalized error category/code/name, elapsed time, first-token latency if any, retry eligibility, fallback availability, selected timeout and network-online state.
- sally.cloud.fallback.succeeded: fallback duration and first-token latency, plus the normalized primary error category.
- sally.cloud.request.succeeded: selected model, total duration and whether fallback was used.

Diagnostics deliberately do not store the user's prompt, local salary/attendance data, or Sally's generated response. Event records stay in the existing device-local diagnostics store; no new upload or cloud analytics path is added.

## Device test

1. Install the signed Release-Test APK over the existing app; do not uninstall or clear app storage.
2. Confirm Gemini Cloud AI consent is enabled and the user is signed in. Do not use salary, leave, attendance, NIC, account or other personal details in the test prompt.
3. Ask one ordinary general question, such as: Give me a general science fact.
4. Note whether the final status shows Primary Gemini or Flash Lite.
5. Export the existing device Diagnostics report and share it for review. The new event names above will show the primary error category and timing.
6. Repeat once on a stable Wi-Fi or mobile connection if the first result was a network error.
7. Recheck offline Sally, local salary/leave/OT replies, Cloud consent, App Check, chat cancellation and privacy screening.

## Do not do

- Do not lower or raise timeouts, swap models, disable App Check or bypass the privacy screen until the captured primary failure evidence is reviewed.
- Do not merge to main, publish a production release, or send a real FCM update notification from this Release-Test branch.
