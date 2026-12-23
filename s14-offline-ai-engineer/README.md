# S14 Offline AI Maintenance Engineer

Private Android-only project area. This project is isolated under s14-offline-ai-engineer/ and must not alter the Salary Pro application.

## Privacy boundary

- Never commit S14 manuals, fault-code documents, wiring diagrams, scans, extracted text, OCR results, embeddings or other confidential railway material.
- No cloud inference, analytics, telemetry, remote document indexing or runtime network dependency.
- User manuals are selected from phone storage, processed on-device and stored in app-private encrypted storage.
- The manifest removes INTERNET and ACCESS_NETWORK_STATE permissions. The installed app is intended to work with network access disabled.
- Optional voice input uses only Android's on-device SpeechRecognizer factory. No online recognition fallback is used.

## Target device

- TECNO SPARK 40 Pro+
- Android 15
- MediaTek Helio G200
- 8 GB physical RAM
- 40+ GB free storage (user-reported)

## Prototype 0.6.0 features in source

1. Local PDF import, digital text extraction and bundled Latin OCR for scanned pages.
2. AES-256-GCM encrypted PDF vault and encrypted page-text index using Android Keystore.
3. Sinhala/English mixed search with exact six-digit fault-code prioritization.
4. Fault-code catalogue parsed from locally imported manual pages with document/page references.
5. Evidence-aware Sinhala first-pass report that does not equate a generic Engine mention with proof of a no-start failure.
6. Guided questionnaire for starting/cranking symptoms, alarm state and affected power car.
7. Encrypted local manual PDF viewer with page navigation.
8. Technical English/Sinhala dictionary.
9. AES-GCM encrypted maintenance history stored on-device.
10. PDF export of maintenance history.
11. Password-protected backup/restore of maintenance history only.
12. Local app PIN gate with salted PBKDF2 verifier and background-return reauthentication.
13. Optional on-device voice input when supported by the Android system and installed language model.
14. GGUF model import and experimental llama.cpp CPU inference. Model files are separate from the APK and repository.

## Current boundaries

- The guided questionnaire gathers symptoms; it is not a validated diagnostic decision tree and does not prescribe repairs.
- Fault code extraction is based on locally indexed text and its current six-digit/component-label pattern. Review extracted entries against the original manual.
- The on-device voice recognizer may not support Sinhala on every phone. When unavailable, type the query; the app does not switch to an online recognizer.
- The PDF viewer has page navigation but not pinch-zoom, annotations or diagram highlighting yet.
- Maintenance backups contain history records only, not the confidential PDF manuals or GGUF model. Re-import those locally after restoring.
- Current app lock is one PIN, not separate Technician/Supervisor accounts or role-based permissions.
- Deleting a file is not a promise of physical secure overwrite on flash storage.
- GGUF model loading, inference quality, peak RAM and thermal behavior require testing on the target handset.

## Build and tests

GitHub Actions runs the local unit tests and then assembles a debug APK. It also checks that PDFs, GGUF models and LiteRT-LM files are not committed.

A green CI build proves that the checked-in code passed the configured automated tests and compiled. It does not prove a bug-free app, device compatibility or railway engineering approval.

## Safety

- Public MTU PowerLine information is generic unless approved S14-specific documentation confirms the exact configuration.
- OCR from wiring diagrams is approximate. Always check the original drawing.
- Do not infer connector IDs, fuse/relay positions, wire colours, voltage values or repair procedures.
- The prototype must not be used to direct operational maintenance, bypass safety systems or perform live electrical work.
- Braking, traction, high-voltage, engine-control and safety-interlock work requires current approved Sri Lanka Railways/OEM procedures, competent authorization, isolation, LOTO and discharge verification.
