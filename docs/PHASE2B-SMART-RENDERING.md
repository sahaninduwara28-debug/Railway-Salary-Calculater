# Phase 2B — Smart Rendering Engine

## Purpose
Implement view-aware, lazy rendering on top of the Build #1480 / Phase 2A diagnostics baseline. Keep salary, OT, leave, attendance, paysheet, Profile and security behaviour intact while avoiding work for hidden screens.

## Changes
- Add an in-memory view invalidation controller in `www/salary-pro-smart-render.js`.
- Refresh only the active dirty screen after data changes or navigation.
- Split `renderCore` into dashboard, attendance/calendar and salary-history targets.
- Defer Profile form hydration, Paysheet comparison rendering and Settings form construction until those screens are opened.
- Keep Sync Center refresh on entry; keep existing lock, security, calendar and preference refreshes on Settings entry.
- Measure per-view render duration as `smart_render.view_<screen>` in the existing privacy-safe performance report.
- Cache the new helper in the offline app shell with a new shell cache version.

## Safety boundaries
- No salary formula, OT rule, leave quota, storage schema, Firestore rule, App Check or cloud-sync behaviour is intentionally changed.
- The rendering engine keeps only view IDs, dirty flags and render counts in memory.
- No user text, salary data, attendance records, profile fields or paysheet values are captured by the engine.
- Failed view rendering leaves the view dirty so it can retry on the next navigation.
- Existing direct refresh functions remain available for explicit restore and edit flows.

## Validation
`npm run test:smart-rendering` checks dirty-state transitions, lazy view routing, retained UI targets, and offline caching. The Android workflow runs this regression test before building the APK.
