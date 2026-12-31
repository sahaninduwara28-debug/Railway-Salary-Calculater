# Sally Multilingual E5 Small — Experimental Offline Semantic Search

## Purpose

Add a real multilingual text-embedding model to Sally in a separate stage after the ONNX Runtime Web engine passed the TECNO KM7 smoke test.

## Model

- Repository: `Xenova/multilingual-e5-small`
- Pinned revision: `761b726dd34fb83930e26aab4e9ac3899aa1fa78`
- Quantization: Transformers.js `q8`, using the model's quantized ONNX artifact.
- Output: 384-dimensional embeddings.
- Languages: the upstream E5 model supports 100 XLM-R languages, including Sinhala, but upstream notes that low-resource languages may have lower quality.
- Licence: MIT for the model; Transformers.js is Apache-2.0.
- The quantized ONNX weights are 118 MB; tokenizer/config files add additional download size. The app describes the one-time download as approximately 140 MB.

## User download and privacy

- Model loading is initiated only when the user presses the explicit **Download / prepare offline model** button.
- Browser caching is enabled. The intended workflow is one online model download followed by local on-device embedding/search.
- No salary, attendance, leave, profile or saved-knowledge records are read by this first model smoke/search stage.
- The app sends no user query or passage to an inference server. The only network activity during initial preparation is fetching the pinned public model files and runtime resources.
- The demo corpus is synthetic sample material, not official Sri Lanka Railway rules.

## E5 usage

The model requires the `query: ` prefix for search queries and `passage: ` for searchable documents, including non-English text. Embeddings are mean-pooled and L2-normalized; cosine similarity is then calculated locally.

## QA gates

1. Node CI downloads and runs the actual pinned q8 ONNX model against Sinhala and English sample text.
2. Verify 384-dimensional finite, normalized embeddings.
3. Verify English and Sinhala annual-leave queries rank the corresponding synthetic leave passages above the sample OT/salary distractors.
4. Android APK compiles and signature-verifies.
5. Physical TECNO KM7 test: user downloads model once on Wi-Fi, runs Sinhala and English search, then repeats in Airplane Mode. This is required before accepting offline readiness.

## Limits

This is a sentence-embedding retrieval model, not a generative chatbot. It returns ranked passages; it does not write new answers or calculate salary/OT. Official railway rules and personal records are not integrated in this stage.

## Build #1132 — WebView stale app-shell and live download diagnostics

The user's Build #1131 retest still showed the exact prior 12.6% / tokenizer state. Inspection found that the service worker's shell cache key had not changed with the new HTML/download recovery code. A WebView still controlled by the earlier worker could therefore keep serving its previous cached `index.html`.

Follow-up actions:
- Bump app shell from `salary-pro-v3-6-shell-37-offline-ocr-row-aware-parser` to `salary-pro-v3-6-shell-38-e5-download-recovery`.
- On install, the new worker fetches the refreshed app shell; activation deletes the previous `salary-pro-v3-*` cache and claims clients.
- Add a visible `Download Recovery v2 · SW shell-38` label so the user can verify that the updated HTML is active.
- Add live network diagnostics for each model request: attempt, HTTP status, final host, content-length, content-encoding, range support, bytes received and stream completion.
- Surface exhausted request failures explicitly instead of leaving the last small tokenizer file's completed status visible.

This build is a diagnostic/compatibility retest. The screenshot after install must first show `SW shell-38`; the request diagnostics then tell whether the model weights request actually starts, receives an HTTP response, and transfers bytes.


## Build #1145 — Chromium partial-Range HTTP-cache poisoning fix

Root-cause research identified a matching upstream Transformers.js issue: [huggingface/transformers.js#1561](https://github.com/huggingface/transformers.js/issues/1561), fixed upstream by [PR #1564](https://github.com/huggingface/transformers.js/pull/1564). The upstream patch adds `cache: 'no-store'` to the `Range: bytes=0-0` metadata request because Chromium can store a 206 one-byte response against the resource URL and later reuse it for a full GET.

Salary Pro uses a custom `env.fetch` wrapper, so it must apply the cache policy itself rather than relying on a library patch that may not be present in the pinned Transformers.js bundle.

Changes in this build:
- Every model GET handled by the Sally fetch wrapper uses `cache: 'no-store'`. This covers metadata Range probes, full model GETs (also bypassing any previously poisoned browser HTTP-cache entry), and byte-range resume requests.
- The Transformers.js Cache API remains enabled separately. Successfully completed model files continue to be persisted under `env.cacheKey`.
- Rotate the model Cache API namespace from `salary-pro-sally-e5-cache-v1` to `salary-pro-sally-e5-cache-v2-range-no-store` so a partial/corrupt cached ONNX or tokenizer file from earlier attempts is not reused.
- Rotate Service Worker shell and E5 runtime cache versions to `shell-39` and `salary-pro-e5-runtime-v4.3.4-range-no-store`.
- Update the visible panel label to `Download Recovery v3 · SW shell-39`.

Regression coverage:
- Metadata `Range: bytes=0-0` keeps its original Range header but forces `cache: 'no-store'`, even when the caller requests `force-cache`.
- Full GET retries and resumed Range GETs both use `cache: 'no-store'`.
- Existing transient retry, stream interruption, byte-range integrity, and idle-timeout tests remain required.
- The Service Worker integration test verifies old E5 runtime cache versions are deleted and the new cache is used.

Device acceptance remains mandatory: the TECNO KM7 must show shell-39, then the ONNX request must report a full HTTP response and increasing received bytes, complete the expected ONNX file size, verify the full model cache, and finish Sinhala/English inference. CI success alone does not prove the physical Android WebView transfer succeeds.


## Build #1153 — Bundle the pinned E5 model into Android APKs

The TECNO KM7 retest of Build #1152 remained at 12.6%: tokenizer/config assets completed, but the large ONNX model did not complete. Repeated retry, Range-resume and Chromium HTTP-cache workarounds did not make the Android WebView transfer reliable.

The Android workflow now downloads the exact pinned model files during the build, verifies SHA-256 for every asset, writes a local manifest under `www/models/Xenova/multilingual-e5-small/`, and runs the actual Sinhala/English ONNX inference test with remote downloads disabled. Capacitor then copies the model files into the APK.

At runtime, Android prefers the packaged `/models/` assets, disables remote model downloads and avoids creating a second 140 MB Cache API copy. Web/PWA remains compatible with its existing first-use download/cache path when the packaged manifest is absent. A native Android APK missing the bundle fails clearly rather than silently retrying the same failing network download.

The APK will be substantially larger (approximately 140 MB of model files in addition to the app). The pinned model is MIT-licensed and every bundled file is SHA-256 checked during the build. This removes the unreliable first-run model transfer from Android; actual TECNO KM7 inference still requires device acceptance testing.


## Build #1164 — Automatic Offline Sally and local Chat retrieval

The TECNO KM7 retest showed that the bundled E5 model loaded successfully after the user manually pressed Prepare, but the setup button returned after an Android process/WebView restart. The ONNX/WASM session is held in memory and cannot survive process death; the pinned model files remain bundled in the APK.

The Android app now starts E5 automatically when the Sally tab is opened, retries readiness checks on foreground return and after App Lock is dismissed, and shares one preparation promise so multiple lifecycle events do not start duplicate model loads. The manual button is hidden on success and becomes a retry control only after a genuine failure. PWA first-use downloads remain opt-in because they can be approximately 140 MB.

The Chat with Sally flow now invokes local semantic retrieval from previously saved public-source notes when the device is offline or optional Gemini Cloud AI fails App Check. Matching extracts are shown with original source links and an explicit note that they are retrieved references, not generated official advice. Existing private salary, attendance, leave and OT calculations remain local intent handlers. The E5 knowledge retrieval does not read those private app records.

Synthetic sample passages have been removed from the end-user search. No matching saved source means Sally says so and gives practical next steps instead of inventing Railway rules. Device acceptance remains required after Build #1164.


## Build #1171 — Keep developer tests out of the normal Sally screen

The optional Gemini Nano availability probe and ONNX Runtime smoke-test controls are now grouped inside a collapsed “Advanced diagnostics & experimental AI” section. Normal employees see the Sally chat, automatic offline-ready status and saved-source features without being asked to run developer tests. The tools remain available for support and diagnostics when explicitly expanded. The Service Worker shell cache is rotated to shell-43 to deliver the updated screen.


## Build #1192 — Final integrated Android validation

This final candidate is based on the successful Build #1191 Salary Live Tracker branch and retains the Sally automatic E5 startup, locally saved-source semantic retrieval, no-synthetic-demo search, and collapsed Advanced diagnostics UX from the validated Sally work.

Integrated modules retained on this branch include Salary Live Tracker with neutral possible-credit notifications, official Treasury 2026/2027 payment calendar references, Railway Master Data Profile cascade, Salary Scale Finder / Paysheet Audit, OT and Holiday reference advisor, offline paysheet OCR, local ONNX and bundled multilingual E5.

Build #1192 synchronizes the visible Sally shell badge with the active Service Worker shell version (44). The workflow is expected to run the complete existing functional, offline, privacy, security, Android-signing and packaging suites again. A green CI build is not a substitute for physical TECNO KM7 acceptance testing: verify automatic Sally initialization, offline chat/retrieval, existing saved data, and update installation without uninstalling.


## Offline-data chat hang guard — Build #1247 candidate

The Airplane Mode recording shows that the UI remained responsive and accepted
typed input. It ends with "Whats your name" still in the input box and the Send
button not pressed, so it does not establish that a submitted message hung.

The source review nevertheless found a risk: an unrecognised offline message
can enter local E5 saved-source retrieval and keep the chat busy if its
inference promise never settles. This candidate:
- answers identity and small-talk questions locally without E5 or Cloud AI;
- caps saved-source retrieval at 30 seconds and reports a technical timeout
  without saving the user's prompt;
- records online/offline state and message start/completion/failure metadata;
- keeps the Send control re-enabled in the existing `finally` block; and
- preserves local salary, attendance, OT and leave handlers and Cloud
  consent/App Check protections.

Device acceptance is required after Build #1247: enable Airplane Mode, tap Send
for both "What's your name?" and a Sinhala question, verify a response or
timeout fallback, then submit a second message to confirm the chat is unlocked.


## Offline Sally wrong intent and UI load correction — Build #1251 candidate

The TECNO KM7 Airplane Mode video shows the submitted message \`Hi whats your name\`.
The previous exact-match identity regex missed the leading greeting and
unpunctuated \`whats\`, so the request incorrectly ran E5 saved-source retrieval
and returned an unrelated Sri Lanka transport-source list.

Corrections:
- Normalize leading greetings, punctuation and spacing before local intent matching.
- Route identity, greeting and small-talk responses locally before E5/Cloud paths.
- Limit each E5 search to eight saved source candidates, each capped at 700 characters.
- Cache document embeddings for up to three unchanged saved-source sets; repeat queries embed only the new query.
- Apply minimum similarity and top-result separation guards before displaying a saved source.
- Display at most two short, URL-cleaned source previews.
- Yield to the UI before inference and record query-free ranking diagnostics.

The UX regression test executes the exact local intent matcher against the
video's English phrase and Sinhala/English variants. Physical TECNO KM7
Airplane Mode testing remains mandatory before calling the freeze resolved.


## Build #1253 candidate — Worker-based offline inference and lifecycle diagnostics

The TECNO KM7 diagnostic after Build #1252 recorded the correct local identity
answer in 38 ms, but an offline E5 semantic search took 12.075 seconds. The
previous implementation ran Transformers.js/ONNX in the page context, so WASM
inference could contend with the Android WebView UI thread.

Changes:
- Move Transformers.js and ONNX inference into a same-origin background Worker.
- Keep a small Promise-based request facade on the WebView main thread.
- Serialize Worker operations so consecutive sends cannot overlap ONNX batches.
- Add bounded preparation/search timeouts and terminate a stuck Worker.
- Warm up the q8 WASM session during automatic model preparation with a fixed,
  non-user system query, moving cold session setup away from the first question.
- Preserve the 8-passage limit and in-worker document-embedding cache.
- Cache the Worker script under the versioned E5 runtime cache and rotate the
  shell cache to install the new architecture.
- Record worker preparation/inference times, ranking confidence, candidate
  count, cache reuse and main-thread long tasks without logging prompts or
  private payroll data.
- Record WebView background/foreground lifecycle transitions. Unconfirmed
  session endings are informational, not crash warnings.
- Treat offline network state as informational in this offline-first app.

TECNO KM7 device acceptance remains mandatory:
1. Open Sally while online and allow automatic Worker preparation to finish.
2. Enable Airplane Mode.
3. Send `Hi whats your name` and confirm an immediate local answer.
4. Search a saved Railway source while scrolling and navigating other tabs.
5. Repeat the same search; diagnostics should show
   `reusedDocumentEmbeddings=true`.
6. Inspect `sally.e5.worker.ready`, `sally.offline.search.ranked` (score,
   margin and inference time), and `sally.ui.long_task`.
7. A Worker timeout must release Send and allow another message.

CI protocol tests do not replace physical-device UI and Sinhala/English
retrieval tests.
