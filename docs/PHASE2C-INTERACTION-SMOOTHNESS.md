# Phase 2C — Interaction Smoothness & Rendering Efficiency

## Purpose
Continue from Build #1510 / Phase 2B and target remaining navigation delay and layout instability without changing payroll behaviour.

## Changes
- Replace animated global/programmatic navigation scrolling with instant top reset only when the selected page changes and the scroll position is non-zero.
- Add stable, content-free data-action labels to the five bottom navigation buttons so interaction reports can identify which tab was selected.
- Reserve the salary chart's final 245px height before first paint to avoid intrinsic canvas resizing.
- Add a weakly keyed in-memory chart cache. Redraw only when month/history data, canvas dimensions, DPR, or theme colours change.
- Invalidate the Dashboard chart cache on theme change and redraw only when Dashboard is active.
- Upgrade performance instrumentation to v1.3.0 and retain up to 32 recent Long Tasks with minimal static attribution.
- Correlate each measured interaction's input-delay and JS-processing windows with overlapping Long Tasks, exporting at most three overlaps for each phase.
- Preserve memory-only reporting, no network calls, and no salary/attendance/user-content capture.
- Bump the offline shell cache and add Android CI coverage for Phase 2C plus the full Sally E5 model build/verification path.

## Safety boundaries
No salary, OT classification/rates, leave calculations, attendance, paysheet reconciliation, Firestore rules, App Check, or storage schema changes are intended. Chart cache keys remain in memory and are never exported. Long Task attribution excludes source URLs and user content.

## Validation
- npm run test:performance-baseline
- npm run test:smart-rendering
- npm run test:phase2c-performance
- Android CI continues to run salary/OT, Sally E5 and APK model-verification steps for this Phase 2C branch.
