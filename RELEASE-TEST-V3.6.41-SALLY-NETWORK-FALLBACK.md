# V3.6.41 Sally network error and fallback release test

- Scope: classify Firebase `fetch-error` / network transport failures as `network_error`, not `rate_limited`.
- Rate-limit classification requires an explicit HTTP 429 or a `RESOURCE_EXHAUSTED` signal.
- Retryable network failures may switch to the existing Flash Lite fallback when no partial Primary response has been emitted.
- Existing Primary timeout remains 15 seconds; Flash Lite timeout remains 8 seconds.
- No prompts, replies, salary, attendance, leave, account data or secrets are added to diagnostics.
- Build is release-test only. No production release, FCM update notification, merge to main, or change to baseline/build-426.
