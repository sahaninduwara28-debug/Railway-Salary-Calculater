# Salary Pro — Phase 2 Android Keystore Integration Audit

Status: design and compatibility audit only. No production vault format, data key, local storage record or user authentication behaviour is changed by this document.

## Current vault design found in the Build #930 source

- The browser-side vault is implemented in `www/vault.js`.
- A random 256-bit data key encrypts the application state with WebCrypto AES-GCM.
- The data key is wrapped by a password-derived AES-GCM key using PBKDF2-SHA-256 (310,000 iterations in the current source).
- The encrypted envelope is stored in IndexedDB; the optional server recovery key is RSA-OAEP-SHA256 wrapped.
- Once unlocked, the WebView imports the data key as a WebCrypto `CryptoKey`. The app needs that key in memory to continue using the existing WebCrypto encryption path.

## What Android Keystore can and cannot do here

Android Keystore can keep a device key non-exportable and enforce restrictions on how that key is used. Hardware backing varies by device; StrongBox is optional and may be slower or unavailable. A device may instead use a Trusted Execution Environment (TEE) or a software-backed implementation.

The existing WebCrypto key cannot simply be replaced with an Android Keystore alias: WebCrypto in the WebView does not receive a `CryptoKey` handle backed by the Android Keystore. A native bridge would have to perform cryptographic operations itself or unwrap a device-local copy of the existing data key for the WebView.

## Preferred low-risk integration proposal

1. Keep the existing portable Master Password envelope and RSA recovery envelope unchanged.
2. Add a separate device-local wrapper record, stored locally and never included in cloud sync, exported backups or server recovery payloads.
3. Generate a random AES-256-GCM device wrapper key in Android Keystore. Use a 12-byte IV and a full 128-bit authentication tag.
4. Encrypt only the already-wrapped local data-key copy with the Keystore key. Do not encrypt the entire application state through a second code path in this first implementation.
5. Add optional biometric authorization to the Keystore key only after checking the TECNO device's supported authenticators and Android API level. Master Password remains the fallback.
6. On devices without hardware-backed keys or biometric support, retain the current Master Password flow. Do not silently downgrade the portable vault's encryption.
7. If the user reinstalls the app, clears device data, changes device, or invalidates biometric enrollment, the device-local wrapper may be lost; the existing Master Password and recovery process must still restore the vault.

## Required on-device capability probe before any vault integration

The probe should generate a temporary test-only Keystore alias, perform an AES-GCM encrypt/decrypt round trip, verify tamper rejection, report the actual key security level when the platform exposes it, and delete the temporary alias.

The probe must report one of:
- StrongBox-backed
- Trusted-Environment-backed
- Software-backed
- Keystore unavailable / unsupported

It must not export or log key material, passwords, NIC values, salary data, attendance data, or decrypted application records.

## Acceptance criteria for the real integration

- Existing vault backups remain readable without a Keystore alias.
- Existing Master Password, server recovery and cross-device restore continue to work.
- Keystore failures are recoverable through the Master Password path.
- Biometric cancellation never deletes, rewraps or locks out the existing vault.
- Device-local wrapper fields are excluded from cloud sync and exported backups.
- AES-GCM tampering fails closed.
- Device with and without StrongBox pass tests.
- No release until the target TECNO device passes install, unlock, biometric cancellation, offline unlock and backup/restore tests.

## Source references

- Current implementation: `www/vault.js`
- Android Keystore reference: https://developer.android.com/privacy-and-security/keystore
- AES-GCM key generation API: https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec
