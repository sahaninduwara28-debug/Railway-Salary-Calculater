#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const privateDir = path.join(root, 'functions', 'private');
fs.mkdirSync(privateDir, { recursive: true });
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
fs.writeFileSync(path.join(root, 'www', 'vault-public-key.pem'), publicKey, { mode: 0o644 });
fs.writeFileSync(path.join(privateDir, 'vault-recovery-private.pem'), privateKey, { mode: 0o600 });
console.log('Created www/vault-public-key.pem (safe to commit).');
console.log('Created functions/private/vault-recovery-private.pem (SECRET — never commit or share publicly).');
console.log('Set the private key as the Firebase Functions secret VAULT_RECOVERY_PRIVATE_KEY.');
