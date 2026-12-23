# S14 Offline AI Maintenance Engineer

Private Android-only project area. This project is intentionally isolated under `s14-offline-ai-engineer/` and must not alter the Salary Pro application.

## Non-negotiable privacy boundary
- Never commit S14 manuals, fault-code documents, wiring diagrams, scans, extracted text, embeddings, or other confidential railway material.
- No cloud inference, analytics, telemetry, remote document indexing, or runtime network dependency.
- User manuals are selected from phone storage, processed on the phone, and stored in app-private encrypted storage.
- Build-time dependency downloads are separate from runtime behavior; the installed app must remain usable with all network access disabled.

## Target device
- TECNO SPARK 40 Pro+
- Android 15
- MediaTek Helio G200
- 8 GB physical RAM
- 40+ GB free storage (user-reported)

## Implemented in prototype 0.4.0
- Local PDF picker (single or multiple files).
- Digital PDF text extraction through PdfBox-Android.
- Scanned-page / wiring-diagram text recognition using Android PdfRenderer and bundled ML Kit Latin OCR.
- Original PDF and extracted page index encrypted using AES-GCM with a key generated in Android Keystore.
- Sinhala / English mixed-symptom tokenization, basic technical synonym expansion, and relevance-ranked local manual search.
- Structured Sinhala first-pass diagnostic report with detected subsystem labels, source excerpts, document/page references, and explicit uncertainty when physical repair location or procedure is not supported.
- Brief public S14 / MTU reference facts bundled separately with publisher and source URL.
- INTERNET and ACCESS_NETWORK_STATE permissions explicitly removed from the merged manifest; Android backup disabled.
- GGUF model import to app-private storage with GGUF header validation and SHA-256 fingerprinting. Model weights are not included in GitHub or CI artifacts.

## Not implemented yet
1. llama.cpp Android/Kotlin GGUF inference runtime and AI chat UI.
2. llama.cpp native inference runtime and true local LLM-generated Sinhala diagnosis / repair explanations.
3. Original diagram page preview from encrypted vault.
4. PIN/biometric app lock and secure document deletion.
5. Real-device verification of OCR accuracy, memory use, thermals and offline operation.
6. Final merged-APK permission audit and APK smoke test.

## Model selection
Do not hard-code an unverified model URL or assume a model is compatible. Evaluate a small multilingual instruct model first, then benchmark a larger candidate on the target phone. Record model license, exact revision, SHA-256, file size, load memory, tokens/sec, thermal behavior, and Sinhala/English test results before recommending it.

## Important source and safety rules
- User-imported manual information must retain the document name and page number.
- Public MTU PowerLine information is generic unless an S14-specific approved document confirms the configuration.
- OCR output from wiring diagrams is approximate and must be checked against the original page image.
- Do not give operational fault-repair instructions where the source does not support them.
- Braking, traction, high-voltage and safety-protection systems require approved railway procedures, competent authorization and proper isolation/LOTO.
- This prototype is currently a document-import and retrieval foundation, not yet an AI maintenance assistant.
