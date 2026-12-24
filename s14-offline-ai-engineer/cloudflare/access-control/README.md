# S14 Secure Access and Document Distribution

This Worker manages S14 accounts, approved Android devices, encrypted document manifests, per-device document grants, and protected delivery. It must never receive a plaintext S14 PDF or a raw document encryption key.

## Confidentiality model

1. The Admin app creates a random UUID before encryption, then encrypts each PDF locally using a random AES-256-GCM document key (DEK). The encrypted package is the 12-byte IV followed by AES-GCM ciphertext and its 16-byte authentication tag.
2. For every selected, approved device, the Admin app wraps the DEK for that device's separate P-256 ECDH public key. It uses an ephemeral P-256 key, ECDH, HKDF-SHA256, and AES-256-GCM. Only the encrypted key envelope is sent to this Worker.
3. D1 stores document metadata, per-device assignments, wrapped-key envelopes, ciphertext hashes, and audit events.
4. **Supabase Storage is private.** The Worker alone accesses the bucket using the server-side `SUPABASE_SECRET_KEY`. The key is never sent to Android and is never committed to GitHub.
5. The Supabase object contains ciphertext only. The Worker checks the current user, session, approved device, and active document grant before returning ciphertext.
6. A signed 72-hour document lease permits an already-authorized device to access its cached encrypted copy offline. Revocation is enforced on reconnection; an offline device can continue only until its lease expires.
7. The local copy must remain in the existing Android Keystore-backed encrypted vault. Plain PDF bytes may exist only in app-private temporary cache while importing/viewing and must be removed immediately afterward.

The Supabase object path is `{organizationId}/{documentId}/document.s14`. No public bucket, public object URL, or signed URL is issued. The bucket must stay private and no broad Storage read/write policies should be created: Worker requests use the Supabase server secret and therefore bypass Storage RLS.

## Required bindings and secrets

- D1 binding `DB` -> `s14-access-control`.
- Plain-text Worker variable `SUPABASE_URL` -> the Supabase project URL.
- Plain-text Worker variable `SUPABASE_BUCKET` -> `s14-private-documents`.
- Worker secret `SUPABASE_SECRET_KEY` -> Supabase secret API key. Store this only as a Cloudflare Worker Secret.
- Worker secrets `BOOTSTRAP_SECRET` and `JWT_PRIVATE_KEY_PKCS8_B64` are also required before first Master Admin bootstrap/login can work. The private signing key must match the public key embedded in the Android app and in this Worker.

Do not put any secret in Android resources, GitHub source, Wrangler `[vars]`, screenshots, or logs.

## Separate device keys

Each Android device must have two unrelated P-256 key pairs:

- ECDSA signing key: signs API request proofs.
- ECDH key-agreement pair: receives wrapped document keys.

Never reuse the signing key for document key agreement. Private keys remain on the device.

## API

- `GET /v1/admin/document-targets`
- `GET /v1/admin/documents`
- `POST /v1/admin/documents` (requires a client-generated document UUID and one envelope per selected device)
- `PUT /v1/admin/documents/{id}/ciphertext`
- `POST /v1/admin/documents/{id}/revoke`
- `POST /v1/admin/documents/{id}/devices/{deviceId}/revoke`
- `POST /v1/admin/documents/{id}/delete`
- `GET /v1/documents`
- `GET /v1/documents/{id}/ciphertext`

Encrypted uploads are limited to 25 MiB. GCM package size is plaintext size plus 28 bytes (12-byte IV + 16-byte tag). The Supabase bucket size limit and MIME allowlist must remain aligned: 25 MiB and `application/octet-stream`.

## Tests

Run the isolated Storage adapter tests with:

```sh
npm test
```

The tests use a mocked fetch implementation and do not contact Supabase or use real secrets.

## Required Android work

The Android app still needs ECDH device-key generation, local PDF encryption before upload, one wrapped DEK per approved device, authenticated ciphertext sync, offline lease verification, ciphertext hash verification, and in-app viewer integration. Do not upload real railway manuals until that integration is built and tested on the target handset.

## Deployment readiness

A successful Worker deployment and `/health` response do not establish that the Android document flow is production-ready. Before production use, provision the bootstrap and signing secrets, verify that the signing key matches the Android public key, complete Android integration, and run end-to-end tests for user/device revocation and document access.

The Supabase project is on its Free plan. Keep usage within its quotas and review the dashboard before adding any paid service.
