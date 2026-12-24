# S14 Secure Document Distribution

## Flow
Admin selects a confidential PDF and recipients in the S14 Admin app. The app creates a UUID first, then encrypts the PDF locally using AES-256-GCM and a fresh random document key. The UUID is included in the cryptographic context so every recipient envelope binds to that exact document. The encrypted bytes are uploaded to a private Cloudflare R2 bucket. The plaintext PDF is never uploaded.

For each approved recipient phone, the Admin app creates a different encrypted key envelope. It uses that device's P-256 ECDH public key, an ephemeral P-256 key, HKDF-SHA256, and AES-256-GCM to wrap the document key. The Worker stores these envelopes in D1. Neither R2 nor the Worker receives the raw document key.

The recipient app authenticates with the server, downloads the ciphertext and only its own envelope, unwraps the key locally, checks the ciphertext SHA-256, and imports the plaintext into the existing Android Keystore-backed DocumentVault. Temporary plaintext must remain within the app-private cache and be deleted after import/view.

## Revocation and offline
Online access is checked against the active account, device, session, and document assignment. A signed document lease lasts at most 72 hours. If an assigned device stays offline after revocation, the previous lease can remain valid until it expires. The app cannot remotely recall information already viewed or copied from a rooted/compromised phone.

## R2 privacy
The bucket must be private. Users do not receive R2 URLs or presigned URLs. Only the authenticated Worker can put/get/delete objects. The Worker handles ciphertext only.

## Current status
- D1 document schema and indexes: applied.
- Worker document endpoints: source prepared, not deployed.
- R2: not enabled yet on the Cloudflare account; enable it from the Dashboard first.
- Worker secrets: not configured yet.
- Android ECDH and local PDF encrypt/wrap primitives: source committed; CI/build still being checked.

Do not upload real railway manuals until the server binding, secret setup, Android flow, and device tests are complete.