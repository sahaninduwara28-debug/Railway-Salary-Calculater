# Phase 2D — Incremental Language & Startup Engine

## Evidence from Build #1515
- Language toggle interactions took 5,664 ms and 5,336 ms.
- The largest two Long Tasks were 5,484 ms and 5,223 ms and overlapped the language-switch JS processing windows.
- The existing legacy translator walked all body text nodes and all elements on every switch.
- The i18next `changeLanguage()` path independently queried all keyed elements again.
- All 151 `data-i18n*` keys are present in both English and Sinhala resource files.

## Changes
- Add a legacy DOM translator with a one-time, idle-batched index of only text nodes and attributes that actually have Sinhala dictionary entries.
- Apply later language changes to the indexed text/attribute sets rather than walking the complete document.
- Maintain the index as dynamic content is inserted, removed, or edited through a bounded MutationObserver.
- Exclude i18next-managed nodes, dynamic release/status content, and editable content from legacy translation.
- Cache i18next keyed elements after the initial document scan. Subsequent language changes apply to the cached set; newly inserted subtrees are indexed separately.
- Avoid calling i18next `changeLanguage()` a second time on startup when it already initialized from the saved language.
- Refresh Settings preferences and Calendar rendering only when those screens are active; mark hidden screens dirty for lazy refresh.
- Translate Profile, Settings, Paysheet and calendar-history dynamic subtrees locally, preserving form values and user-entered text.
- Bundle and cache the new legacy translator for offline use.

## Safety boundaries
- No salary formulas, OT rules/rates, attendance calculations, leave calculations, paysheet values, Firestore data or authentication rules are changed.
- No user text, salary data or attendance data are captured by the translator.
- Text-node English originals are retained only in WeakMaps and the small in-memory index; detached nodes are removed from the index.
- The translator does not modify i18next-managed elements, dynamic update status nodes, or contenteditable/user-entry content.
- No network telemetry or persistent language index is added.

## Validation
- `npm run build:legacy-language`
- `npm run test:legacy-language`
- `node scripts/test-phase2d-language.js`
- `npm run test:i18n`
- Existing salary/OT, Smart Rendering, Phase 2C, Firestore and full Sally E5 APK tests remain enabled in Android CI.
