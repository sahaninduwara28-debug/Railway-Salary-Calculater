# S14 Offline AI — implementation status

## Prototype 0.1.0
- Native Android project scaffold created.
- No INTERNET permission declared.
- Android backup disabled.
- Debug APK workflow added.
- No confidential S14 material or model weights included.

## Not implemented yet
- llama.cpp JNI/runtime integration.
- GGUF file picker/import and checksum validation.
- Local model inference and memory/thermal benchmark.
- Encrypted document vault and offline RAG/OCR.
- PIN/biometric app lock.

## Important
This prototype is a build-system and privacy-boundary test only. It is not an AI assistant yet and must not be used to guide real train maintenance. The next milestone is to produce and inspect the debug APK, then integrate a verified on-device runtime and test it on the TECNO handset.
