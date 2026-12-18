# Sally Offline Intelligence — ONNX Runtime Web 1.31.1

## Purpose

This is the second isolated Sally capability update in the Build #1087 recovery sequence. It verifies that a small ONNX model can execute locally through ONNX Runtime Web's CPU/WASM provider before any language model or embedding model is selected.

## Build lineage

- Recovery base: Build #1087, commit `ade3397158c3440313deecdf83bd48c253a3d516`.
- First Sally update: Gemini Nano availability probe, kept in Draft PR #42.
- This update: Draft PR #43, based on the first update candidate branch.
- ONNX Runtime Web: exact package version `1.31.1`.

## Test design

- Bundle the matching `ort-wasm-simd-threaded.mjs` and `ort-wasm-simd-threaded.wasm` files under `www/onnx/`.
- Use the WASM CPU execution provider and set `numThreads=1`.
- Run a tiny synthetic ONNX Identity model; input `7.25` must return `7.25`.
- The model contains no payroll, attendance, leave, profile, Railway or user data.
- The Sally card displays only the runtime test result and elapsed time.
- For PWA installs, large ONNX assets use a dedicated cache on first use rather than blocking app-shell installation. Android APKs bundle the assets directly.
- Include the Microsoft ONNX Runtime MIT license and a notice in the packaged app.

## Build #1107 validation

- Offline ONNX runtime asset build: PASS.
- Real ONNX Runtime Web WASM inference in Node: PASS (7.25 → 7.25).
- Existing OCR, salary, OT, leave, Calendar, backup, Sally and notification regression tests: PASS.
- Android Debug APK compilation: PASS.
- APK signature verification: PASS.
- APK artifact: `Salary-Pro-Android-Debug-V3.6.50`, 25,231,857 bytes.
- GitHub Release publishing: skipped.
- FCM update notification: skipped.

## Remaining QA

Install the debug APK on TECNO KM7. In Sally tools, run **Sally Offline Intelligence · ONNX Runtime**. The expected result is PASS using the local WASM CPU provider. This device check is still required before accepting the update.

## Strict limits

This phase does not yet add Transformers.js, multilingual embeddings, a language model, semantic document search, translation, or text classification. It does not call the cloud, fetch a model, access Salary Pro records, write to Firebase, or change salary calculations.

## Android WebView loading fix (follow-up)

The first device run exposed a packaging/entry-point mismatch: the runtime attempted to dynamically import the JSEP helper `ort-wasm-simd-threaded.jsep.mjs`, which is intentionally not part of the CPU/WASM-only asset set.

The follow-up fix:
- Imports `onnxruntime-web/wasm` (official conditional WASM-only entry).
- Explicitly sets both `env.wasm.wasmPaths.mjs` and `env.wasm.wasmPaths.wasm` to the bundled local assets.
- Extends CI assertions to forbid JSEP asset requests.
- Continues to disable WebGPU and use the CPU/WASM provider only.

This fix requires a fresh Android APK and a repeat of the TECNO KM7 runtime-card test. The earlier #1108 APK is known to reproduce the missing JSEP helper error and must not be reused for this retest.
