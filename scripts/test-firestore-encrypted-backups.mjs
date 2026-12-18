'use strict';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, deleteDoc } from 'firebase/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectId = 'demo-salary-pro-encrypted-backup-tests';
const rules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
const adminUid = '1X8eXTwV5Aa1JX8EzgOYdbF7Gpr2';

const encryptedEnvelope = {
  format: 'salarypro-vault-v1',
  algorithm: 'AES-256-GCM',
  kdf: 'PBKDF2-SHA256',
  salt: 'synthetic-salt',
  wrapIv: 'synthetic-wrap-iv',
  wrappedKey: 'synthetic-wrapped-key',
  kdfIterations: 310000,
  dataIv: 'synthetic-data-iv',
  ciphertext: 'synthetic-ciphertext',
  recovery: {
    algorithm: 'RSA-OAEP-SHA256',
    wrappedKey: 'synthetic-recovery-wrapped-key'
  },
  updatedAt: '2026-12-18T00:00:00.000Z'
};

function consent(uid) {
  return {
    accepted: true,
    version: 'salarypro-cloud-consent-v1',
    userUid: uid,
    acceptedAt: '2026-12-18T00:00:00.000Z'
  };
}

function encryptedBackup(uid, backup = encryptedEnvelope) {
  return {
    encryptedBackup: backup,
    dataEncrypted: true,
    email: null,
    privacyConsent: consent(uid),
    accountLegalConsent: null,
    updatedAt: '2026-12-18T00:00:00.000Z',
    schemaVersion: 3.5
  };
}

let environment;
let passed = 0;

async function check(name, expected, operation) {
  const result = operation();
  if (expected === 'allow') await assertSucceeds(result);
  else await assertFails(result);
  passed += 1;
  console.log('PASS ' + name);
}

async function main() {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { host: '127.0.0.1', port: 8080, rules }
  });

  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'users', 'legacy-owner'), {
      state: { entries: [], profile: { name: 'Synthetic Legacy Owner' } },
      privacyConsent: consent('legacy-owner')
    });
  });

  const owner = environment.authenticatedContext('new-owner').firestore();
  const legacyOwner = environment.authenticatedContext('legacy-owner').firestore();
  const admin = environment.authenticatedContext(adminUid).firestore();
  const guest = environment.unauthenticatedContext().firestore();

  await check('a user can create a consent-bound encrypted cloud backup', 'allow',
    () => setDoc(doc(owner, 'users', 'new-owner'), encryptedBackup('new-owner')));

  await check('a client cannot create a plaintext state backup even with valid consent', 'deny',
    () => setDoc(doc(owner, 'users', 'plain-create'), {
      state: { entries: [{ date: '2026-01-01', type: 'duty' }] },
      privacyConsent: consent('new-owner')
    }));

  await check('a client cannot create an encrypted backup missing the recovery wrapper', 'deny',
    () => setDoc(doc(owner, 'users', 'missing-recovery'), encryptedBackup('new-owner', {
      ...encryptedEnvelope,
      recovery: null
    })));

  await check('a client cannot create an unsupported envelope format', 'deny',
    () => setDoc(doc(owner, 'users', 'wrong-format'), encryptedBackup('new-owner', {
      ...encryptedEnvelope,
      format: 'unknown-format'
    })));

  await check('a client cannot add plaintext fields beside a valid encrypted backup', 'deny',
    () => setDoc(doc(owner, 'users', 'plaintext-extra-top-level'), {
      ...encryptedBackup('new-owner'),
      salaryDetails: { netPay: 123456, employeeNote: 'synthetic-only' }
    }));

  await check('a client cannot add plaintext fields inside a valid encrypted envelope', 'deny',
    () => setDoc(doc(owner, 'users', 'plaintext-extra-envelope'), encryptedBackup('new-owner', {
      ...encryptedEnvelope,
      salarySnapshot: { netPay: 123456 }
    })));

  await check('a client cannot add an unexpected field to the recovery wrapper', 'deny',
    () => setDoc(doc(owner, 'users', 'plaintext-extra-recovery'), encryptedBackup('new-owner', {
      ...encryptedEnvelope,
      recovery: {
        ...encryptedEnvelope.recovery,
        debugMetadata: { employeeName: 'synthetic-only' }
      }
    })));

  await check('an owner can still read an existing legacy backup for restore', 'allow',
    () => getDoc(doc(legacyOwner, 'users', 'legacy-owner')));

  await check('an owner cannot replace an existing legacy backup with plaintext state', 'deny',
    () => setDoc(doc(legacyOwner, 'users', 'legacy-owner'), {
      state: { entries: [], profile: { name: 'Changed' } },
      privacyConsent: consent('legacy-owner')
    }));

  await check('an owner can migrate a legacy backup by replacing it with an encrypted envelope', 'allow',
    () => setDoc(doc(legacyOwner, 'users', 'legacy-owner'), encryptedBackup('legacy-owner')));

  await check('a user cannot read another account backup', 'deny',
    () => getDoc(doc(owner, 'users', 'legacy-owner')));

  await check('unauthenticated clients cannot read backups', 'deny',
    () => getDoc(doc(guest, 'users', 'new-owner')));

  await check('admin clients cannot directly read user backups', 'deny',
    () => getDoc(doc(admin, 'users', 'new-owner')));

  await check('an owner can delete their own cloud backup', 'allow',
    () => deleteDoc(doc(owner, 'users', 'new-owner')));

  console.log('PASS all ' + passed + ' encrypted Cloud Backup Firestore Emulator checks.');
  assert.equal(passed, 14);
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (environment) await environment.cleanup();
  });
