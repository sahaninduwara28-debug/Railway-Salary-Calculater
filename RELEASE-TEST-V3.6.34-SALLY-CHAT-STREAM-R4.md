# Release-Test V3.6.34 — Sally Experience (R4)

Base: Build #647 / V3.6.33, commit 2b7872a92ec307432914847cc4fe2cc637b07a8d.
Feature branch: feature/continue-from-build-647.
Candidate commit: e4c5298b39d31ba1d5fba96f29410201774610ec.

This R4 candidate includes the Sally chat-first mobile workspace, progressive Gemini streaming, Stop control, local read-only Paysheet Audit, and OT Payout Status. It preserves the pre-existing Sally responsive spacing class required by the V3.6.1 UI contract while applying the new chat-first CSS.

All prior Sally UI/streaming/paysheet/OT tests passed on R3. R4 addresses the separate legacy V3.6.1 responsive UI assertion.
Release-Test only. No public GitHub release or FCM broadcast.
Device QA: docs/qa/SALLY-EXPERIENCE-UPGRADE-V3.6.34.md
