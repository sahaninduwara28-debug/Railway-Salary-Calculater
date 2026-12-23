# S14 Offline AI Maintenance Engineer

Private Android-only project area. This project is intentionally isolated under `s14-offline-ai-engineer/` and must not alter the Salary Pro application.

## Non-negotiable privacy boundary
- Never commit S14 manuals, fault-code documents, wiring diagrams, scans, extracted text, embeddings, or other confidential railway material.
- No cloud inference, analytics, telemetry, remote document indexing, or runtime network dependency.
- Model files and approved knowledge packs are imported locally and stored in app-private storage.
- Build-time dependency downloads are separate from runtime behavior; the installed app must remain usable with all network access disabled.

## Target device
- TECNO SPARK 40 Pro+
- Android 15
- MediaTek Helio G200
- 8 GB physical RAM
- 40+ GB free storage (user-reported)

## Initial engineering approach
1. Verify ABI and runtime compatibility on the actual handset.
2. Start with a small quantized GGUF model and a conservative context window.
3. Integrate an on-device inference runtime (llama.cpp Android/Kotlin binding) behind a replaceable interface.
4. Implement local-only model import, metadata validation, unload/delete, and memory-aware loading.
5. Add an offline retrieval layer for user-approved documents only after local inference passes.
6. Require exact source/page references; label unsupported statements as unverified.
7. Enforce safety boundaries for braking, traction, high-voltage, and protection systems.

## Model selection
Do not hard-code an unverified model URL or assume a model is compatible. Evaluate a small multilingual instruct model first, then benchmark a larger candidate on the target phone. Record model license, exact revision, SHA-256, file size, load memory, tokens/sec, thermal behavior, and Sinhala/English test results before recommending it.

## Security
- No `INTERNET` permission in the production app manifest unless a reviewed, documented exception is approved.
- Do not include confidential content in GitHub Actions artifacts or logs.
- Use Android Keystore-backed encryption for locally imported knowledge packs.
- Keep model packages separate from APK delivery.
- Never treat app obfuscation or device activation as copy-proof protection.

## Current status
Architecture and privacy boundary only. No APK has been built or tested yet. No S14 confidential material is present in this directory.
