# Salary Pro Ultimate — Phase 2 Offline Paysheet OCR

## Source and isolation

- Parent QA branch: `feature/phase1-offline-reliability-v3.6.51`.
- Parent commit: `85c13319e12a9c7225a6baf54ec3a1d923d9c500` (Build #987 QA candidate).
- Work branch: `feature/offline-paysheet-ocr-build-987`.
- App package version remains V3.6.50 for this isolated QA candidate; no production version or release is created.
- `main` and `baseline/build-426` remain untouched.
- This is a code/CI candidate until an APK build and TECNO KM7 airplane-mode test are completed.

## Implementation

1. Pin Tesseract.js 5.1.1 and the English trained-data package 1.0.0 in the development dependencies and lockfile.
2. Build-time script copies the browser API, worker, two LSTM-only WebAssembly core variants (SIMD and non-SIMD), and the English `4.0.0_best_int` trained data into `www/ocr/`.
3. The app starts OCR through local same-origin URLs. It uses `createWorker('eng', 1, ...)`, where OEM 1 selects LSTM-only recognition; no legacy core/model is required.
4. `workerBlobURL:false` makes the Worker load the local worker file directly rather than generating a blob worker.
5. OCR remains local. The input image is passed to the local worker; OCR text and extracted salary fields remain editable and user-confirmed. OCR does not save paysheet data or alter salary records automatically.
6. Large OCR assets are not included in the initial Service Worker precache. They are cached in a separate cache when first requested, to avoid delaying or breaking first application installation.
7. Android and Firebase Hosting validation build the OCR files from locked npm packages before packaging/deploy assembly.

## Accuracy and save-safety follow-up

- A local browser-side image preprocessing step upscales small paysheet photos and normalizes grayscale contrast before passing the image to Tesseract. The image remains on the device.
- Tesseract uses page-segmentation mode 6, preserves inter-word spacing, and is given a 300 DPI hint for printed paysheet text.
- The paysheet parser is a separate, offline-compatible module (www/paysheet-ocr-parser.js) and is shared with Node regression tests.
- The parser recognizes the Railway pay-report rows: Basic, C.O.L.A, Incentive, Travelling allowance, EPF when explicitly printed, Tot.Ded, N.I.PAY / Net Pay, and From Pay.
- Multiple OT payment rows are added together. OT Hrs / hours / day counts and rate multipliers are excluded from OT pay.
- The printed month is parsed from the paysheet header. Missing values remain blank; the parser does not guess or substitute the current month.
- Save requires Basic salary, Net salary, and an explicit user confirmation that every amount was checked against the source image. If From Pay minus Total deductions differs materially from Net salary, the app warns and asks for an explicit decision before saving.
- The offline parser is included in the Service Worker app-shell cache. Its behavior is covered by a synthetic Railway paysheet fixture, including two OT rows and the gross-minus-deductions check.

## Language and scope limits

- This phase packages English OCR only because the existing paysheet OCR called Tesseract with `eng`.
- It does not claim Sinhala paysheet OCR support.
- It does not change the OCR model or make recognition perfect. OCR output is advisory.
- OCR amounts are suggestions only. The employee must inspect the text and every amount before saving.

## Acceptance checks

- `npm ci` installs the pinned package graph.
- `npm run build:offline-ocr-assets` creates the required local runtime files.
- `npm run test:offline-ocr-assets` verifies the local files, runtime URLs, LSTM-only configuration and Service Worker on-demand caching.
- Android build and security audit must pass on the exact commit.
- On TECNO KM7, install the QA APK, select a synthetic English paysheet image, run OCR once online, then switch to airplane mode and run OCR again.
- Verify that extracted text and amounts remain editable, that OCR does not auto-save, and that normal salary, OT, leave, Sinhala/English, startup and notifications are unchanged.

## Known limitations

- Web/PWA users need the first OCR asset download while online; subsequent OCR assets are cached for offline use.
- Android APKs carry the assets locally, so the OCR engine itself does not need network access.
- The exact OCR asset size is reported by the build script and regression test; final APK size must be checked after CI.
- This branch must be forward-ported selectively to the integrated V3.6.58+ line only after review. Do not merge the V3.6.50 QA branch wholesale into the integrated feature source.
