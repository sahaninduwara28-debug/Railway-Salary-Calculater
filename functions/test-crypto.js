'use strict';

// Runtime regression tests for the production Cloud Functions AES-256-GCM helpers.
// These tests use synthetic values only and never contact Firebase or external services.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');
function block(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0 && end > start, 'Could not locate production source block: ' + startMarker);
  return source.slice(start, end);
}

const totpBlock = block('function encryptTotpSecret(', 'function matchingTotpCounter(');
const envelopeBlock = block('function requireVaultEnvelope(', 'function hasValidCloudConsent(');
class TestHttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const sandbox = { crypto, Buffer, HttpsError: TestHttpsError };
vm.createContext(sandbox);
vm.runInContext(
  totpBlock + '\n' + envelopeBlock +
  '\nglobalThis.__crypto = { encryptTotpSecret, decryptTotpSecret, decryptEnvelope };',
  sandbox
);
const api = sandbox.__crypto;

const uid = 'synthetic-test-user';
const pepper = 'synthetic-only-pepper-for-unit-tests';
const secret = 'JBSWY3DPEHPK3PXP';
const record = api.encryptTotpSecret(secret, uid, pepper);

assert.equal(Buffer.from(record.secretIv, 'base64').length, 12,
  'TOTP encryption must use a 96-bit IV.');
assert.equal(Buffer.from(record.secretTag, 'base64').length, 16,
  'TOTP encryption must produce a full 128-bit authentication tag.');
assert.equal(api.decryptTotpSecret(record, uid, pepper), secret,
  'TOTP ciphertext must decrypt for the matching UID.');

assert.throws(() => api.decryptTotpSecret(record, 'different-uid', pepper),
  'TOTP AAD must bind encrypted secrets to the account UID.');
const changedTag = Buffer.from(record.secretTag, 'base64');
changedTag[0] ^= 0x01;
assert.throws(
  () => api.decryptTotpSecret({ ...record, secretTag: changedTag.toString('base64') }, uid, pepper),
  'TOTP tag tampering must fail authentication.'
);
assert.throws(
  () => api.decryptTotpSecret({ ...record, secretIv: Buffer.alloc(8).toString('base64') }, uid, pepper),
  'TOTP IVs outside the 12-byte format must be rejected.'
);
assert.throws(
  () => api.decryptTotpSecret({ ...record, secretTag: Buffer.alloc(12).toString('base64') }, uid, pepper),
  'TOTP tags outside the 16-byte format must be rejected.'
);

const key = crypto.randomBytes(32);
const iv = crypto.randomBytes(12);
const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
const plaintext = Buffer.from(JSON.stringify({ test: true, count: 42 }), 'utf8');
const body = Buffer.concat([cipher.update(plaintext), cipher.final()]);
const ciphertext = Buffer.concat([body, cipher.getAuthTag()]);
const envelope = { dataIv: iv.toString('base64'), ciphertext: ciphertext.toString('base64') };

assert.deepEqual(
  JSON.parse(JSON.stringify(api.decryptEnvelope(envelope, key))),
  { test: true, count: 42 },
  'A valid encrypted recovery envelope must decrypt.'
);

const modifiedCiphertext = Buffer.from(ciphertext);
modifiedCiphertext[modifiedCiphertext.length - 1] ^= 0x01;
assert.throws(
  () => api.decryptEnvelope({ ...envelope, ciphertext: modifiedCiphertext.toString('base64') }, key),
  error => error.code === 'data-loss',
  'A tampered recovery authentication tag must fail with data-loss.'
);
assert.throws(
  () => api.decryptEnvelope({ ...envelope, dataIv: Buffer.alloc(8).toString('base64') }, key),
  error => error.code === 'data-loss',
  'Recovery IVs outside the 12-byte format must be rejected.'
);
assert.throws(
  () => api.decryptEnvelope(envelope, crypto.randomBytes(16)),
  error => error.code === 'data-loss',
  'AES-256 recovery keys must be exactly 32 bytes.'
);

console.log('PASS: TOTP AES-GCM uses a 12-byte IV and explicit 16-byte authentication tag.');
console.log('PASS: TOTP ciphertext is UID-bound and rejects tag/IV tampering.');
console.log('PASS: recovery envelope decrypts only with correct AES-256 key and 16-byte tag.');
console.log('PASS: recovery envelope rejects malformed key, IV and tampered ciphertext.');
console.log('4 Cloud Functions cryptography regression groups passed.');
