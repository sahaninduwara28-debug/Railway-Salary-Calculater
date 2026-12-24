# S14 Offline AI — implementation status

## Beta 0.7 source status

The Beta source includes an offline manual assistant and a separate Maintenance Workspace. It is not an approved railway maintenance instruction system.

### Implemented in source

- Android project under the dedicated S14 folder, minSdk 26, targetSdk 35, ARM64.
- Local multi-PDF import, PDFBox text extraction, PdfRenderer page rendering, bundled Latin OCR and optional local Sinhala Tesseract OCR.
- AES-256-GCM encrypted Manual vault and text index using Android Keystore.
- Sinhala/English manual search and exact fault-code lookup with source PDF/page references.
- Evidence-aware Sinhala first-pass formatter and guided starting/cranking questionnaire.
- Related PDF page image previews in search results, with the same PDF page opening in the Manual Viewer.
- Manual Viewer pinch zoom, pan, annotation and highlight with per-page encrypted annotations.
- Bounded PDF import and image rendering to reduce memory spikes on mobile devices.
- Local GGUF model import and experimental llama.cpp CPU runtime with RAM-aware context/thread profile.
- On-device voice recognition only; Android 13+ checks for an installed Sinhala on-device language model before capture.
- Local Technician/Supervisor accounts, PBKDF2 PIN verifier, encrypted account store and role-aware controls.
- Separate PIN re-authentication when returning to the Workspace from background.
- Daily Checklist records with explicit Not Checked / OK / Defect / N/A states.
- Shift Handover records.
- Photo Evidence image import, size/dimension limits, SHA-256 metadata and AES-GCM encrypted image files.
- User-entered Spare Parts Catalogue with optional related Fault Code and Manual page link.
- Fault History Analytics based on saved maintenance records.\n- Professional PDF report export combining checklist, handover, Maintenance History, spare-parts, approvals, training summary and bounded original photo previews.
- Training Mode questions generated from locally extracted fault-code rows; scores stored locally.
- QR generation and QR decoding from selected image files, with strict local Manual ID/page validation.
- Knowledge links from Fault Code to source Manual page, user-entered parts and saved maintenance history.
- Workspace metadata and photos in a separate AES-GCM encrypted app-private store.\n- Workspace backup/restore with PBKDF2-HMAC-SHA256 + AES-GCM encryption; it includes checklist, handover, parts, training and photo evidence data, with ZIP path/size/metadata validation and photo-folder rollback.
- Offline manifest policy removes INTERNET and ACCESS_NETWORK_STATE; Android automatic backup is disabled.

### Automated test coverage in source

- Fault-code parser adjacent rows, false document reference rejection and page citation.
- No-start formatter direct/context evidence separation.
- Exact fault-code filtering and dictionary lookup.
- Manual QR payload encode/decode and invalid-ID/page rejection.
- Training question generation only from four or more unique imported fault codes.
- Checklist status defaults do not imply an inspection passed.

### Explicit limitations / not yet verified

- The local AI receives OCR/text snippets; it cannot visually inspect the rendered wiring diagram pixels. The user must inspect original page images for wire colour, connector pin, symbols and physical location.
- The OCR/text index may not identify a specific wiring drawing. When no exact page is confirmed, the app must label the image as an unverified Manual preview rather than a confirmed diagram.
- Sinhala OCR needs a user-imported valid `sin.traineddata` file. Sinhala speech recognition depends on device language-model availability.
- The checklist is a generic record template, not an OEM/S14 approved inspection procedure.\n- Supervisor approval is a local workflow status and reviewer note, not a digital signature or an official Sri Lanka Railways approval.
- Parts data and stock quantities are user-maintained and are not validated against an official parts database.
- Training Mode is a fault-code memory quiz, not a practical competency assessment.
- Analytics summarizes saved entries and does not calculate reliability/failure rates.
- Current encrypted Maintenance History backup excludes confidential PDFs, GGUF files, Workspace records and photo binaries. Keep originals separately.
- Photo evidence is imported from a file picker; live camera capture is not included.
- Local Workspace records are not synchronized across devices. QR IDs resolve only in the installation where the Manual with that ID is imported.
- The Beta package uses a separate application ID. The older app's encrypted files and Android Keystore keys are not automatically shared with the Beta.
- Stable-signed updates require the private keystore and GitHub Actions secrets described in SIGNING-SETUP.md.
- No real-device QA has verified this latest Beta on the TECNO SPARK 40 Pro+ yet. Large PDF import/render, gallery image providers, OCR, QR image decode, background lock, biometric behavior and GGUF thermal/RAM performance still need handset testing.
- Formal security review, penetration testing and Railway/OEM engineering approval are outstanding.

## Safety and evidence rules

- Never commit confidential railway manuals, wiring diagrams, scans, OCR text, extracted indexes, embeddings or GGUF weights.
- A fault-code description is not automatically a confirmed root cause.
- OCR must be checked against the original PDF, especially wiring labels and connector IDs.
- Do not infer fuse/relay/connector positions, wire colours, voltage values or repair steps not supported by approved documents.
- No bypass/live-work directions for braking, traction, high-voltage, engine-control or safety-interlock systems. Follow current approved Sri Lanka Railways/OEM procedures, isolation, LOTO, discharge verification and competent authorization.

## CI

- Gradle 9.8.1, Android Gradle Plugin 9.4.1, built-in Kotlin with Kotlin Gradle Plugin 2.5.0, Java 17. Gradle 9.8.1 is within the current-major two-minor grace band and is fully supported by KGP 2.5.0; AGP 9.4.1 requires Gradle 9.6.0 or newer.
- Android NDK 27.2.12479018 and CMake 3.22.1.
- The workflow checks that confidential PDF/GGUF/LiteRT-LM assets are not committed.
- Passing CI proves only that configured automated tests and compilation succeeded; it does not prove the app is bug-free or approved for live maintenance use.
