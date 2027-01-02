# Phase 2E — Theme & Navigation Smoothness

## Evidence from Build #1524
- Theme button interactions reached 1,176 ms and 1,048 ms.
- Their JavaScript processing windows overlapped Long Tasks of 955 ms and 960 ms.
- The instrumented Dashboard renderer and chart were each below 100 ms, indicating that the full-dashboard render alone did not explain the long interaction.
- The Entries navigation interaction reached 1,136 ms with a 1,010 ms Long Task overlap, while the Attendance Calendar renderer was measured at only 5.7 ms.
- Source inspection found that every `section.tabview` replayed a rise animation and every card replayed a glass entrance animation when a hidden screen became visible. Cards also use expensive glass/backdrop effects.

## Changes
- Suppress section/card entrance animations after the first tab navigation so previously hidden screens do not replay dozens of glass/transform animations on every visit.
- Defer navigation scroll reset to the next animation frame instead of doing it synchronously inside the tab click handler.
- Record navigation view-update, scroll-reset and frame-commit timings separately.
- During theme changes, temporarily suppress card/control transitions while the inherited palette changes.
- Remove the unnecessary synchronous full-Dashboard render from the theme toggle.
- Redraw only the Dashboard canvas on the next animation frame when Dashboard is visible; retain a pending chart refresh when another tab is active and refresh it when Dashboard is next opened.
- Add stable theme-control diagnostics and function timing for `toggleTheme`.
- Keep the current theme persistence key and existing light/dark CSS variable values unchanged.
- Bump the service-worker shell cache and add Phase 2E regression tests.

## Safety boundaries
No salary formulas, Basic/240 OT rates, attendance or leave calculations, paysheet values, employee records, Firebase rules, authentication or App Check behavior are intentionally changed. Theme selection remains stored in the same `salaryProTheme` local-storage key. Navigation still changes the same existing view IDs and keeps the same selected-tab behavior.

## Validation
- `npm run test:phase2e-theme-navigation`
- Existing Salary/OT, i18n Phase 2D, Phase 2C and Phase 2B suites remain in Android CI.
- All ten Sally E5 offline model build/inference/verification gates remain enabled for this branch.
