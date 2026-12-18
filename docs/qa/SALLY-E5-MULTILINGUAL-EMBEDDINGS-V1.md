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
