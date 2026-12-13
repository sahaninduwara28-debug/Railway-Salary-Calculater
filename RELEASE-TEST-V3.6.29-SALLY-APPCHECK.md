# Salary Pro V3.6.29 Release-Test

Purpose: verify bounded retry for transient Android Play Integrity NETWORK_ERROR (-3) during Sally Gemini Cloud AI startup.

Changes under test:
- Version metadata: 3.6.29.
- App Check remains mandatory for Gemini Cloud AI.
- Native App Check token acquisition retries only network-related Play Integrity failures, with 5s and 10s backoff.
- Failed retries enter a 30s cooldown and retain the Offline Sally fallback.
- No debug App Check provider, App Check bypass, production release, or FCM broadcast is enabled.

Preflight source branch: feature/sally-app-check-network-retry-v3.6.29
