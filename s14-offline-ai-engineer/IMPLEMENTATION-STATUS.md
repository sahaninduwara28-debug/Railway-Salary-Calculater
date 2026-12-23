# S14 Offline AI — implementation status

## Prototype 0.6.0

This is a private, Android-only prototype for local S14 maintenance-document lookup. It is not an approved railway maintenance instruction system.

### Implemented in source

- Android project targeting API 35, minSdk 26, ARM64.
- Import one or multiple PDF manuals locally.
- Extract selectable PDF text on-device with PdfBox-Android.
- Render scanned pages locally and run bundled ML Kit Latin OCR. OCR text from diagrams may be incomplete or wrong.
- Encrypt source PDFs and page-text indexes with AES-256-GCM using an Android Keystore key.
- Search local encrypted page indexes with Sinhala/English aliases and direct fault-code matching.
- Extract six-digit fault-code rows from imported manual text where the code is followed by a component label and colon-style description; return source document and page.
- Sinhala first-pass report that separates direct no-start evidence from contextual engine/system mentions.
- Guided questionnaire to capture starting/cranking symptoms, alarm presence and affected power car. It records answers only; it does not independently establish a fault or prescribe a repair.
- Local manual PDF viewer with page navigation. The PDF is decrypted to app-private cache only while viewing and deleted on close; stale view/import files are cleaned at next app launch.
- Local technical English/Sinhala dictionary.
- Maintenance log stored as encrypted AES-GCM JSON using an Android Keystore key.
- Maintenance history PDF export.
- Password-protected maintenance-history backup/restore using PBKDF2-HMAC-SHA256 and AES-GCM. This backup contains maintenance records only; it does not include imported manuals or GGUF model weights.
- Local app PIN gate. PIN verifier is derived with PBKDF2-HMAC-SHA256 and a random salt; the app asks for the PIN on launch and after returning from background.
- Optional microphone input uses Android's on-device SpeechRecognizer API only. It is enabled only on API 31+ when on-device recognition is reported available. Sinhala language support depends on the device's installed on-device recognizer; there is no online fallback.
- INTERNET and ACCESS_NETWORK_STATE are removed from the merged manifest; Android backup is disabled.
- Local GGUF model import and llama.cpp CPU runtime remain available as an experimental path. The GGUF file is not included in GitHub or the APK.

### Automated tests

GitHub Actions now runs app:testDebugUnitTest before assembling the debug APK. Synthetic tests cover:
- Adjacent fault codes parsed from a sample text block.
- Rejection of a six-digit document identifier without a fault-description pattern.
- Source document/page references in extracted fault-code rows.
- No-start evidence separation in the Sinhala formatter.
- Dictionary lookup.

### Not implemented / not verified

- No separate Technician/Supervisor accounts or role-specific permissions yet. Current PIN is one local app-access PIN.
- No guarantee of secure physical overwrite when deleting files; flash storage may retain old blocks.
- Maintenance backups exclude imported source PDFs and GGUF files.
- The PDF viewer currently provides page navigation; pinch-zoom, diagram annotations and connector highlighting are not implemented.
- Full semantic/vector retrieval, OCR improvements for fine wiring labels, model-based Sinhala reranking, and Sinhala speech quality validation.
- On-device GGUF loading, token speed, RAM peaks, sustained thermal behavior and Sinhala technical answer quality on the TECNO SPARK 40 Pro+.
- Real-device smoke tests for import, deletion, restore, voice input, model inference and offline behavior.
- Final installed-APK permission inspection on the target handset.
- Formal security review, penetration testing and railway engineering/OEM validation.

## Safety and evidence rules

- User-imported railway manuals, wiring diagrams, scans, OCR text and extracted indexes must never be committed to GitHub or uploaded to external services.
- Public MTU PowerLine information is generic unless an approved S14-specific source confirms the exact configuration.
- A fault-code description is not automatically a confirmed cause. Search output is a lead for investigation, not a diagnosis.
- OCR results must be checked against the original PDF page, especially wiring labels and connector IDs.
- Do not infer fuse/relay/connector positions, wire colours, voltage values or repair steps not explicitly supported by approved documents.
- No bypass/live-work directions for braking, traction, high-voltage, engine-control or safety-interlock systems. Follow the current approved Sri Lanka Railways/OEM procedures, isolation, LOTO, discharge verification and competent authorization.

## CI

- Gradle 8.10.2, Android Gradle Plugin 8.7.3, Java 17.
- Android NDK 27.2.12479018 and CMake 3.22.1.
- The workflow checks that no PDF, GGUF or LiteRT-LM files are committed.
- Passing CI means unit tests and compilation succeeded; it does not prove that the application is bug-free or operationally safe on a real train or handset.
