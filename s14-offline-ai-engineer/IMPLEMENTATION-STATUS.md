# S14 Offline AI — implementation status

## Prototype 0.4.0
- Native Android project scaffold created for the TECNO SPARK 40 Pro+ target.
- PDF picker supports importing one or multiple manuals from local phone storage.
- Digital PDF text extraction is performed on-device with PdfBox-Android.
- Scanned/diagram pages are rendered locally with Android PdfRenderer and processed by the bundled Latin ML Kit text-recognition model.
- Original PDFs and page-text indexes are encrypted with AES-256-GCM using a key generated in Android Keystore.
- Sinhala / English mixed symptom search recognizes common Sinhala terms and ranks related technical variants (for example, engine / start / starter / crank).
- Search output is formatted as a structured Sinhala report: problem summary, detected subsystem labels from matched manual text, evidence excerpts, page references, limits on physical-location claims, and safety notes.
- Android backup is disabled; INTERNET and ACCESS_NETWORK_STATE permissions are explicitly removed from the merged manifest.
- GGUF model import copies a selected file into app-private storage, validates the GGUF magic header, and records SHA-256. Model weights are not included in source control or CI artifacts.

## Not implemented yet
- GGUF model import into app-private storage, magic-header validation, and SHA-256 integrity fingerprinting are implemented. The model is not bundled in the APK or repository.
- Pinned llama.cpp source is fetched during CI and built as an ARM64 Android JNI library. The app can load a local GGUF model and generate a first-pass Sinhala answer using retrieved manual excerpts. This is an initial CPU-only inference prototype and still requires on-device compatibility, RAM, Sinhala quality, and safety validation.
- Full semantic/vector retrieval and model-based Sinhala query understanding / reranking.
- Original diagram page preview from the encrypted vault.
- PIN/biometric app lock and explicit secure deletion workflow.
- Merged-manifest and installed-APK network-permission audit on a real device.
- Device testing for OCR accuracy, peak RAM, thermal behavior and large manuals.

## Limitations and safety
- OCR from dense wiring diagrams is approximate. A recognized wire label or connector ID must be checked against the original page image.
- Prototype 0.4.0 imports and verifies a local GGUF model file but does not yet run inference. It produces an evidence-based Sinhala report from keyword/synonym-ranked manual passages. It is not yet a local LLM and must not be presented as a confirmed fault diagnosis.
- The MTU PowerLine fault-code document is for PAU Engine / ECU4, plant numbers 210 and 212, and is dated 2013-09. Confirm applicability to the exact train/power car and current approved documentation before maintenance decisions.
- This prototype must not be used to direct operational maintenance, bypass safety systems, or perform live electrical work.

Build tooling: GitHub Actions uses Gradle 8.10.2 with Android Gradle Plugin 8.7.3. This is a CI-only toolchain update; it does not change the app runtime or confidential document handling.


Native build verification is pending in GitHub Actions; no APK with the new llama.cpp runtime is considered verified until that job succeeds.


Build pipeline note: CI now installs Android NDK and CMake directly with sdkmanager; the prior setup-android action failed while trying to resolve the obsolete `tools` SDK package.

CI retry: use sdkmanager discovered from the installed Android command-line tools directory rather than assuming a `latest` symlink exists.
