# S14 Secure Access and Document Distribution

This Worker manages accounts, device approvals, encrypted document manifests, and protected delivery. It must never receive a plaintext S14 PDF or a raw document encryption key.

## Confidentiality model
1. The Admin app creates a random UUID before encryption, then encrypts each PDF locally using a random AES-256-GCM document key (DEK). The encrypted package is the 12-byte IV followed by AES-GCM ciphertext and its 16-byte authentication tag. That same UUID is used as the cryptographic context for all recipient envelopes and the server manifest.
2. For every selected, approved device, the Admin app wraps the DEK for that device's separate P-256 ECDH public key. It uses an ephemeral P-256 key, ECDH, HKDF-SHA256, and AES-256-GCM. Only the encrypted key envelope is sent to this Worker.
3. D1 stores document metadata, per-device assignments, wrapped-key envelopes, ciphertext hash, and audit events.
4. R2 is private. The Worker is the only access path. No public R2 URL or user-facing presigned URL is issued.
5. The User app downloads ciphertext only after user, session, device, and assignment checks. It unwraps the DEK locally and verifies SHA-256 before decrypting.
6. A signed 72-hour document lease permits an already-authorized device to access its cached encrypted copy offline. Revocation is enforced on reconnection; an offline device can continue only until its lease expires.
7. The local copy must remain in the existing Android Keystore-backed encrypted vault. Plain PDF bytes may exist only in app-private temporary cache while importing/viewing and must be removed immediately afterward.

The R2 object contains ciphertext only. D1 contains access-controlled document titles and assignment metadata; the raw PDF and DEK never reach the server.

## Required bindings
- D1 binding DB -> s14-access-control.
- Private R2 binding DOCS -> s14-private-documents.
- Do not enable public access on the R2 bucket.

## Separate device keys
Each Android device must have two unrelated P-256 key pairs:
- ECDSA signing key: signs API request proofs.
- ECDH key-agreement pair: receives wrapped document keys.

Never reuse the signing key for document key agreement. Private keys remain on the device.

## API
- GET /v1/admin/document-targets
- GET /v1/admin/documents
- POST /v1/admin/documents (requires the client-generated documentId UUID and one envelope per selected device)
- PUT /v1/admin/documents/{id}/ciphertext
- POST /v1/admin/documents/{id}/revoke
- POST /v1/admin/documents/{id}/devices/{deviceId}/revoke
- POST /v1/admin/documents/{id}/delete
- GET /v1/documents
- GET /v1/documents/{id}/ciphertext

Encrypted uploads are limited to 25 MiB. GCM package size is plaintext size plus 28 bytes (12-byte IV + 16-byte tag).

## Required Android work
The Android app still needs ECDH device-key generation, local PDF encryption before upload, one wrapped DEK per approved device, authenticated ciphertext sync, offline lease verification, ciphertext hash verification, and in-app viewer integration. Do not use real railway manuals in R2 before this integration is built and tested.

## Current blockers
- R2 is not enabled on the connected Cloudflare account. The Cloudflare API returned error 10042 and requires enabling R2 in the Cloudflare Dashboard.
- The Worker currently has no BOOTSTRAP_SECRET or JWT_PRIVATE_KEY_PKCS8_B64 secrets configured.
- The new Android cryptographic flow and the MainActivity authorization gate have not yet been committed or device-tested.

Do not treat the service as production-ready until the private R2 bucket is bound, secrets are provisioned securely, and Android integration passes CI and target-device tests.