# Android Keystore Vault Protection — V3.6.58 Design

**Status:** design / QA proposal only; no Android runtime code changes in this document.  
**Base source:** `fix/startup-v3.6.58-admin-preserved` at `aa03146cbb0f325ef7988299a3159e6f7859a2a4`.  
**Goal:** add optional device-local Android Keystore protection without changing the portable Master Password, cloud-backup or recovery format.

## 1. Existing vault that must be preserved

The current `www/vault.js` implementation already provides:

- A random 256-bit data-encryption key (DEK).
- AES-256-GCM encryption for the serialized application state.
- PBKDF2-SHA256 Master Password wrapping with a 16-byte salt and 310,000 iterations.
- A 12-byte IV for each GCM operation.
- A portable envelope named `salarypro-vault-v1`.
- An RSA-OAEP-SHA256 recovery wrapper for the same DEK.
- IndexedDB persistence in `salary-pro-secure-vault/vault/main`.
- Fail-closed restore and durable-save behavior covered by existing regression tests.

The encrypted cloud-backup rules have also been hardened separately to allow only the documented encrypted envelope and its expected metadata. A device-only Keystore value must never be added to the cloud envelope or Firestore backup document.

## 2. Proposed separation of responsibilities

Keep two distinct key-protection paths:

### Portable recovery path — unchanged

The existing Master Password and RSA recovery envelope remains the portable source for:
- Manual encrypted export.
- Cloud encrypted backup.
- Restore on a replacement phone.
- Restore on Web/PWA where Android Keystore is unavailable.

The current `salarypro-vault-v1` format must remain readable. No existing backup migration or schema rewrite is included in Phase 1.

### Android device-local path — new optional layer

On supported Android devices, create an app-scoped AES-256-GCM wrapping key under the Android Keystore provider.

- Suggested alias: `salarypro.vault.local.wrap.v1`.
- Configure AES/GCM/NoPadding, encrypt/decrypt purposes, randomized encryption, and a 128-bit GCM authentication tag.
- Require user authentication for a local unwrap operation when biometric/device-credential unlock is enabled.
- Use a per-operation IV; never hard-code or reuse an IV.
- Persist only the wrapped DEK, IV and non-sensitive metadata in app-private storage (for example, a dedicated SharedPreferences record). Never persist raw DEK bytes, passwords or biometric material there.
- Keep the device-local wrapper out of Cloud Firestore, manual portable backup exports and the RSA recovery payload.
- Recreate the local wrapper after a successful Master Password / RSA recovery on a replacement or reset device.

This layer is a convenience and at-rest protection for the local device. It does not replace the Master Password or portable recovery.

## 3. Authentication and hardware capability

Use Android `BiometricPrompt` with a `CryptoObject` for the Keystore cryptographic operation. The UI-only biometric plugin call must not be treated as equivalent to cryptographic key authorization.

- Prefer per-operation authentication where the supported Android API allows it.
- Support device credential fallback only when explicitly configured by the user.
- On older API levels, use the compatible Keystore authentication parameters; if the requested guarantee cannot be provided, fall back to the existing Master Password path and report that device-local biometric wrapping is unavailable.
- StrongBox is optional. Attempt it only when supported and fall back safely to the platform Keystore / TEE. Do not fail vault creation solely because StrongBox is missing.
- Report the actual key security level when the platform can verify it: StrongBox, Trusted Execution Environment, software-backed or unknown. Never label a key hardware-backed based only on the presence of Android Keystore.
- Keep the current Capacitor 7 dependency line. `@aparajita/capacitor-biometric-auth` 9.1.2 remains the compatible line here; do not upgrade to the 10.x Capacitor 8 line as part of this work.

## 4. Important security boundary

Android Keystore protects its own key material from extraction and can enforce key-use authorizations. However, if a local DEK is unwrapped and then returned into JavaScript/WebView memory, a compromised WebView or hooked app process may still access that plaintext DEK while the vault is unlocked.

Therefore:
- Phase 1 must describe this honestly as a non-exportable device wrapping key with an authenticated unwrap, not as “all salary data is hardware-encrypted end-to-end”.
- Do not log keys, passwords, IVs, wrapped payloads, salary values or decrypted state.
- Do not return the Keystore wrapping key to JavaScript.
- A later, separately reviewed Phase 2 may move the actual local encrypt/decrypt operations behind a native opaque handle if the security benefit justifies the additional architecture and migration risk.

## 5. Recovery and failure behavior

Never clear IndexedDB, LocalStorage or cloud records because a Keystore operation fails.

The UI must distinguish:
- Keystore key missing after reinstall / device restore.
- Key invalidated after lock-screen or biometric enrollment changes.
- Biometric cancelled or unavailable.
- Hardware-backed security unavailable.
- Corrupt or mismatched local wrapper.
- Existing portable vault successfully unlocked with Master Password or RSA recovery.

In these cases, preserve the existing encrypted vault and provide a clear, explicit route to unlock via the existing portable credential, then recreate the optional local wrapper only after successful verification. No automatic data deletion, silent reset or plaintext fallback is allowed.

## 6. Compatibility constraints

- Web/PWA must keep using the current WebCrypto vault without requiring Android APIs.
- Android devices without usable biometric hardware must still be able to use the Master Password and restore existing backups.
- Existing `salarypro-vault-v1` records, existing RSA recovery envelopes and encrypted Cloud Backups must remain compatible.
- A local Keystore wrapper is device-bound and must never be copied to another phone as if it were portable.
- No change to salary, OT, leave, paysheet, NIC, attendance or notification logic.
- Do not raise `minSdk` merely to simplify Keystore integration; check current device support and the MobSF Build #959 minSdk warning separately.

## 7. Required implementation and acceptance gates

Before changing runtime files:

1. Add an idempotent native plugin/bridge patch that works after the current `npx cap sync android` build step; generated `android/` files are not committed in the integrated source branch.
2. Add a native unit/instrumentation test for key creation, authenticated GCM wrap/unwrap, IV/tag tampering, cancellation, missing key and invalidation.
3. Add JS regression tests proving the Web/PWA path is unchanged and that the cloud/portable envelope never includes the local Keystore alias or wrapper.
4. Add migration tests proving existing V1 vaults and old encrypted backups still open with the Master Password / recovery path.
5. Verify the real TECNO KM7 hardware capability and behavior on-device; test a second Android device or emulator without biometric hardware as a fallback case.
6. Confirm App Lock / Auto Lock, cold start, force-stop recovery, backup/restore, offline use and Sinhala/English switching are unchanged.
7. Keep the implementation in an isolated QA branch and Draft PR. No production release, Firebase rules deployment or FCM broadcast without explicit approval.

## 8. Official references

- Android Keystore system: https://developer.android.com/privacy-and-security/keystore
- Android cryptography guidance: https://developer.android.com/privacy-and-security/cryptography
- `KeyGenParameterSpec`: https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec
- Capacitor biometric plugin changelog: https://github.com/aparajita/capacitor-biometric-auth/blob/main/CHANGELOG.md

## Decision

Proceed with a documentation and native-prototype phase first. Do not change `www/vault.js`, the portable envelope, cloud Firestore rules, Master Password recovery or production data until the design has been reviewed and the native test harness can demonstrate the failure/recovery cases above.
