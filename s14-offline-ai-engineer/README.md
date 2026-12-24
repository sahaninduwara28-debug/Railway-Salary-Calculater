# S14 Offline AI Maintenance Engineer — Beta 0.7.4

Private Android-only project area. S14 remains isolated under `s14-offline-ai-engineer/` and must not alter the Salary Pro application.

## Privacy and deployment boundary

- No S14 manuals, fault-code documents, wiring diagrams, scans, OCR output, embeddings or GGUF weights may be committed to GitHub or uploaded to a cloud service.
- Local manuals, PDF viewing, OCR, search, maintenance records and on-device AI run offline. `INTERNET` is used only for Cloudflare authentication/device approval and encrypted document synchronization; `ACCESS_NETWORK_STATE` remains absent.
- User manuals, search indexes, workspace records, photos and annotations are stored in app-private storage with AES-GCM encryption using Android Keystore keys.
- Optional voice input uses Android's on-device speech recognizer only. Sinhala speech support depends on the device's installed offline language model.
- Sinhala OCR is optional and requires the user to import a valid `sin.traineddata` file locally; the language model is not in GitHub or the APK.
- QR generation and decoding uses ZXing locally. QR scan is from an image file; the app does not request camera permission.
- A separate Beta application ID is used so the old S14 install is not overwritten. Android app storage and Keystore keys are separate between the old app and the Beta.

## Target device (user-reported)

- TECNO SPARK 40 Pro+
- Android 15
- MediaTek Helio G200
- 8 GB physical RAM
- 40+ GB free storage

## App navigation and developer information

The Android app uses a focused six-section bottom navigation to keep the landing page uncluttered:

- Home: short dashboard and quick links.
- Manuals: local PDF import, browse and removal controls.
- Diagnosis: fault-code browser, guided diagnosis, offline voice input, local GGUF model and manual-evidence search with diagram previews.
- Maintenance: maintenance records, history, dictionary, workspace, knowledge links, report export and encrypted backup (role-gated).
- Cloud: user/device administration, invitations, encrypted document sharing and assigned-manual sync (role-gated).
- Settings: PIN, biometric sign-in, OCR tools, local accounts, privacy and About S14.

About S14 lists the Founder & Developer as Sahan Induwara, with a mail link to the developer email and a Facebook Page link supplied by the developer. This is personal contact information for the developer, not a support or official Sri Lanka Railways contact channel.

## Features in source

### Manual and technical knowledge

1. Import one or more PDF manuals locally; digital text extraction with PDFBox.
2. Scanned-page OCR using bundled on-device Latin OCR and optional user-imported Sinhala Tesseract model.
3. AES-256-GCM encrypted PDF vault and encrypted text index.
4. Sinhala/English mixed search and exact six-digit fault-code lookup with source document/page references.
5. Evidence-aware Sinhala report and guided questionnaire for starting/cranking symptoms.
6. Original PDF page image previews for related/manual evidence pages; open the same page in the zoom/pan/annotation viewer.
7. PDF pinch zoom, pan, local freehand marks and highlight annotations, encrypted separately from the original manual.
8. English/Sinhala technical dictionary.
9. Local GGUF import and experimental llama.cpp CPU inference with a RAM-aware context profile.
10. Offline QR Manual links carrying a validated local Manual ID and PDF page. QR images can be decoded from a selected image file.

### Maintenance workspace

1. Daily inspection record template with date, Power Car, per-item status and notes.
2. Shift handover records including completed work, pending work, active faults and safety notes.
3. Photo evidence import from an image picker with Fault Code, Power Car, description, SHA-256 and AES-GCM encrypted local file storage.
4. User-maintained spare-parts catalogue with Part Number, system, Power Car, stock note, Fault Code and optional Manual page link.
5. Fault history summary based on saved maintenance records.
6. Technician Training Mode quiz generated from the fault-code records extracted from the user's imported Manuals.
7. Knowledge links connecting a Fault Code to its source Manual page, linked parts and previous maintenance records.
9. Local encrypted data store with bounded record counts, validation and atomic replacement of metadata files.\n10. Separate passphrase-encrypted Workspace backup/restore with photo files; ZIP paths, entry counts and size limits are validated.\n11. Professional PDF report export combining checklists, handovers, maintenance records, parts, approvals, training summary and a bounded number of photo previews.

### Accounts and existing tools

- Separate local Technician/Supervisor PIN accounts with PBKDF2-HMAC-SHA256 verifiers and AES-GCM encrypted account storage.
- Supervisor-gated Manual/model imports, account management, parts catalogue editing, analytics, report export and history backup.
- Shared-device authentication uses an individual PIN per account. Device biometrics are not used to distinguish individual railway employees.
- Encrypted maintenance-history backup/restore remains available.

## Important boundaries

- Wiring preview images are rendered from the original local PDF. The text-only local AI runtime does **not** inspect image pixels; it must not claim to have visually verified connector pins, wire colours, symbols or locations.
- The diagram search uses text/OCR/page metadata. If an exact drawing page cannot be identified, the app labels a page as an unverified Manual preview or reports that no matching diagram page was confirmed.
- OCR can misread small wiring labels. Always inspect the original drawing at full zoom.
- The Daily Checklist is an administrative record template, not a validated S14/OEM inspection checklist.\n- Supervisor approvals are local workflow records with username/status/review notes; they are not cryptographic signatures or official Railway authorizations.
- The Spare Parts Catalogue is user-entered data; stock quantities and part compatibility are not independently verified.
- Training Mode tests recognition of fault-code descriptions from imported Manuals; it is not a practical maintenance qualification or repair instruction.
- Analytics summarizes stored records; it is not a failure-rate or reliability calculation.
- The existing Maintenance History backup does not include Workspace records or photos. The separate Workspace backup includes Workspace records and photo binaries, but not confidential source PDFs, GGUF model weights, user accounts or Maintenance History. Export both backups separately and keep original PDFs/models separately. QR links are installation-local and should be regenerated after importing Manuals into another installation.
- Photo evidence is selected from a file picker; direct in-app camera capture is not included.
- The PDF viewer and workspace require real-device tests for large manuals, image formats, memory, screen lifecycle and repeated navigation.
- Deleting files does not guarantee physical secure overwrite on flash storage.

## Build, tests and validation

GitHub Actions runs unit tests before building the APK. The workflow checks that confidential PDF/GGUF/LiteRT-LM files are not committed and audits the merged APK for runtime network permissions.

A green CI build means the checked-in version passed the configured automated tests and compilation. It does not prove a bug-free app, reliable OCR/AI output, handset performance or railway engineering approval. The latest source revision must pass CI before a new Beta APK is distributed.

## Safety

- Public MTU PowerLine information is generic unless approved S14-specific documentation confirms the exact configuration.
- A fault-code description is not automatically a confirmed root cause.
- Do not infer connector IDs, fuse/relay positions, wire colours, voltage values or repair steps not explicitly supported by approved documents.
- Do not use the prototype to direct operational maintenance, bypass safety systems or perform live electrical work.
- Braking, traction, high-voltage, engine-control and safety-interlock work requires current approved Sri Lanka Railways/OEM procedures, competent authorization, isolation, LOTO and discharge verification.
