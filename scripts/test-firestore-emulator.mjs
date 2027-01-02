import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} from '@firebase/rules-unit-testing';
import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  runTransaction
} from 'firebase/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectId = 'demo-salary-pro-rules-tests';
const rules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
const adminUid = '1X8eXTwV5Aa1JX8EzgOYdbF7Gpr2';
const dayKey = '2026-12-16';

let passed = 0;
let environment;

async function check(name, expected, operation) {
  try {
    const promise = operation();
    if (expected === 'allow') await assertSucceeds(promise);
    else await assertFails(promise);
    passed += 1;
    console.log('PASS ' + name);
  } catch (error) {
    console.error('FAIL ' + name + ': ' + (error?.message || error));
    throw error;
  }
}

function validConsent(uid) {
  return {
    accepted: true,
    version: 'salarypro-cloud-consent-v1',
    userUid: uid,
    acceptedAt: '2026-12-16T00:00:00.000Z'
  };
}

function validEncryptedEnvelope(extra = {}, recoveryExtra = {}) {
  return {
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
      wrappedKey: 'synthetic-recovery-wrapped-key',
      ...recoveryExtra
    },
    updatedAt: '2026-12-16T00:00:00.000Z',
    ...extra
  };
}

function validUserBackup(uid, extra = {}) {
  return {
    state: { entries: [], paysheets: [], history: [] },
    email: uid + '@example.test',
    privacyConsent: validConsent(uid),
    accountLegalConsent: {
      accepted: true,
      version: 'salary-pro-legal-v1',
      acceptedAt: '2026-12-16T00:00:00.000Z',
      privacy: true,
      terms: true
    },
    adminSummary: { entries: 0, otHours: 0, paysheets: 0, history: 0 },
    updatedAt: '2026-12-16T00:00:00.000Z',
    schemaVersion: 3.5,
    ...extra
  };
}

function usageRecord(extra = {}) {
  return {
    dayKey,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    totalRequests: 1,
    successCount: 1,
    errorCount: 0,
    totalLatencyMs: 125,
    lastLatencyMs: 125,
    lastSuccess: true,
    model: 'gemini-3.8-flash',
    platform: 'android',
    ...extra
  };
}

async function main() {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules
    }
  });

  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'users', 'alice'), { displayName: 'Test Alice' });
    await setDoc(doc(db, 'users', 'bob'), { state: {}, privacyConsent: validConsent('bob') });
    await setDoc(doc(db, 'unrelated', 'alice', 'daily', dayKey), usageRecord());
  });

  const alice = environment.authenticatedContext('alice').firestore();
  const validOwner = environment.authenticatedContext('alice-new').firestore();
  const noConsentOwner = environment.authenticatedContext('alice-no-consent').firestore();
  const forgedConsentOwner = environment.authenticatedContext('alice-forged-consent').firestore();
  const withdrawnConsentOwner = environment.authenticatedContext('alice-withdrawn').firestore();
  const invalidTimestampOwner = environment.authenticatedContext('alice-invalid-time').firestore();
  const admin = environment.authenticatedContext(adminUid).firestore();
  const guest = environment.unauthenticatedContext().firestore();

  await check('unauthenticated users cannot read user backups', 'deny',
    () => getDoc(doc(guest, 'users', 'alice')));
  await check('a user can read their own backup', 'allow',
    () => getDoc(doc(alice, 'users', 'alice')));
  await check('a user cannot read another account backup', 'deny',
    () => getDoc(doc(alice, 'users', 'bob')));
  await check('admin cannot directly read user backup documents', 'deny',
    () => getDoc(doc(admin, 'users', 'alice')));

  await check('valid owner-bound cloud consent allows a plaintext backup', 'allow',
    () => setDoc(doc(validOwner, 'users', 'alice-new'), validUserBackup('alice-new')));
  await check('backup creation without cloud consent is denied', 'deny',
    () => {
      const data = validUserBackup('alice-no-consent');
      delete data.privacyConsent;
      return setDoc(doc(noConsentOwner, 'users', 'alice-no-consent'), data);
    });
  await check('cloud consent for a different UID is denied', 'deny',
    () => setDoc(doc(forgedConsentOwner, 'users', 'alice-forged-consent'),
      validUserBackup('alice-forged-consent', { privacyConsent: validConsent('bob') })));
  await check('withdrawn cloud consent cannot create a backup', 'deny',
    () => setDoc(doc(withdrawnConsentOwner, 'users', 'alice-withdrawn'),
      validUserBackup('alice-withdrawn', { privacyConsent: { ...validConsent('alice-withdrawn'), accepted: false } })));
  await check('non-string consent timestamp cannot create a backup', 'deny',
    () => setDoc(doc(invalidTimestampOwner, 'users', 'alice-invalid-time'),
      validUserBackup('alice-invalid-time', { privacyConsent: { ...validConsent('alice-invalid-time'), acceptedAt: 123 } })));
  await check('a user cannot create a backup under another UID', 'deny',
    () => setDoc(doc(alice, 'users', 'bob-shadow'), validUserBackup('alice')));
  const extraFieldOwner = environment.authenticatedContext('alice-extra-field').firestore();
  await check('user backup rejects unapproved top-level fields', 'deny',
    () => setDoc(doc(extraFieldOwner, 'users', 'alice-extra-field'),
      validUserBackup('alice-extra-field', { admin: true })));
  const invalidLegalOwner = environment.authenticatedContext('alice-invalid-legal').firestore();
  await check('user backup rejects malformed account legal consent', 'deny',
    () => setDoc(doc(invalidLegalOwner, 'users', 'alice-invalid-legal'),
      validUserBackup('alice-invalid-legal', { accountLegalConsent: { accepted: true, version: 'x' } })));
  const bothBackupOwner = environment.authenticatedContext('alice-both-backups').firestore();
  await check('plaintext and encrypted backup payloads cannot coexist in one user document', 'deny',
    () => setDoc(doc(bothBackupOwner, 'users', 'alice-both-backups'),
      validUserBackup('alice-both-backups', {
        encryptedBackup: { format: 'salarypro-vault-v1', algorithm: 'AES-256-GCM' },
        dataEncrypted: true
      })));
  const badSummaryOwner = environment.authenticatedContext('alice-bad-summary').firestore();
  await check('Admin summary rejects invalid negative counters', 'deny',
    () => setDoc(doc(badSummaryOwner, 'users', 'alice-bad-summary'),
      validUserBackup('alice-bad-summary', { adminSummary: { entries: -1, otHours: 0, paysheets: 0, history: 0 } })));
  const encryptedOwner = environment.authenticatedContext('alice-encrypted').firestore();
  await check('a structurally marked encrypted backup remains supported', 'allow',
    () => {
      const data = validUserBackup('alice-encrypted');
      delete data.state;
      data.encryptedBackup = validEncryptedEnvelope();
      data.dataEncrypted = true;
      return setDoc(doc(encryptedOwner, 'users', 'alice-encrypted'), data);
    });
  const injectedEnvelopeOwner = environment.authenticatedContext('alice-injected-envelope').firestore();
  await check('an encrypted envelope cannot carry additional plaintext fields', 'deny',
    () => {
      const data = validUserBackup('alice-injected-envelope');
      delete data.state;
      data.dataEncrypted = true;
      data.encryptedBackup = validEncryptedEnvelope({ payrollSnapshot: { netPay: 123456 } });
      return setDoc(doc(injectedEnvelopeOwner, 'users', 'alice-injected-envelope'), data);
    });
  const injectedRecoveryOwner = environment.authenticatedContext('alice-injected-recovery').firestore();
  await check('an encrypted recovery wrapper cannot carry additional metadata fields', 'deny',
    () => {
      const data = validUserBackup('alice-injected-recovery');
      delete data.state;
      data.dataEncrypted = true;
      data.encryptedBackup = validEncryptedEnvelope({}, { debugMetadata: { nic: 'synthetic' } });
      return setDoc(doc(injectedRecoveryOwner, 'users', 'alice-injected-recovery'), data);
    });
  await check('a user can delete their own cloud backup', 'allow',
    () => deleteDoc(doc(alice, 'users', 'alice')));
  await check('a user cannot delete another account backup', 'deny',
    () => deleteDoc(doc(alice, 'users', 'bob')));

  const aliceUsage = doc(alice, 'sallyAiUsage', 'alice', 'daily', dayKey);
  await check('an owner can create privacy-safe Sally usage counters', 'allow',
    () => setDoc(aliceUsage, usageRecord()));
  await check('an owner can update counters using the expected increment rules', 'allow',
    () => updateDoc(aliceUsage, {
      updatedAt: serverTimestamp(),
      totalRequests: 2,
      successCount: 2,
      errorCount: 0,
      totalLatencyMs: 250,
      lastLatencyMs: 125,
      lastSuccess: true
    }));
  await check('a user cannot read Sally usage audit counters', 'deny',
    () => getDoc(aliceUsage));
  await check('admin can read privacy-safe Sally usage audit counters', 'allow',
    () => getDoc(doc(admin, 'sallyAiUsage', 'alice', 'daily', dayKey)));
  await check('admin retains the existing collection-group read access for daily audit subcollections', 'allow',
    () => getDoc(doc(admin, 'unrelated', 'alice', 'daily', dayKey)));
  await check('ordinary users cannot read unrelated daily audit subcollections', 'deny',
    () => getDoc(doc(alice, 'unrelated', 'alice', 'daily', dayKey)));
  await check('Sally usage records cannot contain salary fields', 'deny',
    () => setDoc(doc(alice, 'sallyAiUsage', 'alice', 'daily', '2026-12-15'),
      usageRecord({ dayKey: '2026-12-15', salary: 123456 })));
  await check('one account cannot write another account Sally counters', 'deny',
    () => setDoc(doc(alice, 'sallyAiUsage', 'bob', 'daily', dayKey), usageRecord()));

  for (const collection of [
    'vaultOtp',
    'vaultRecoveryTokens',
    'vaultTotpFactors',
    'vaultRecoverySettings',
    'vaultTotpEnrollments',
    'calendarTokens',
    'sallyCloudRateLimits',
    'adminVaultAudit'
  ]) {
    await check(collection + ' remains inaccessible to normal users', 'deny',
      () => setDoc(doc(alice, collection, 'test-record'), { value: 'synthetic' }));
    await check(collection + ' remains inaccessible to admin clients', 'deny',
      () => getDoc(doc(admin, collection, 'test-record')));
  }

  const salaryReporter = environment.authenticatedContext('salary-reporter').firestore();
  const salaryReporterTwo = environment.authenticatedContext('salary-reporter-two').firestore();
  const salaryReportRef = doc(salaryReporter, 'salaryLiveReports', '2026-12', 'members', 'salary-reporter');
  const salaryStatsRef = doc(salaryReporter, 'salaryLiveStats', '2026-12_BOC');
  await check('salary community report and aggregate counter must be written atomically', 'allow',
    () => runTransaction(salaryReporter, async transaction => {
      const report = await transaction.get(salaryReportRef);
      const stats = await transaction.get(salaryStatsRef);
      if (report.exists()) return;
      transaction.set(salaryReportRef, {
        uid: 'salary-reporter',
        monthKey: '2026-12',
        bankCode: 'BOC',
        status: 'received',
        source: 'manual',
        reportedAt: serverTimestamp(),
        schemaVersion: 1
      });
      transaction.set(salaryStatsRef, {
        monthKey: '2026-12',
        bankCode: 'BOC',
        receivedCount: stats.exists() ? stats.data().receivedCount + 1 : 1,
        updatedAt: serverTimestamp(),
        schemaVersion: 1
      });
    }));
  await check('salary report owner can read their private submission', 'allow',
    () => getDoc(salaryReportRef));
  await check('a previously submitted report cannot be replayed to increment the aggregate again', 'deny',
    () => updateDoc(salaryStatsRef, {
      receivedCount: 2,
      updatedAt: serverTimestamp()
    }));
  await check('another employee cannot read private salary reports', 'deny',
    () => getDoc(doc(salaryReporterTwo, 'salaryLiveReports', '2026-12', 'members', 'salary-reporter')));
  await check('signed-in users can read bank/month aggregate counts', 'allow',
    () => getDoc(doc(salaryReporterTwo, 'salaryLiveStats', '2026-12_BOC')));
  await check('salary report cannot be submitted without matching aggregate transaction', 'deny',
    () => setDoc(doc(salaryReporterTwo, 'salaryLiveReports', '2026-12', 'members', 'salary-reporter-two'), {
      uid: 'salary-reporter-two',
      monthKey: '2026-12',
      bankCode: 'PEOPLES',
      status: 'received',
      source: 'manual',
      reportedAt: serverTimestamp(),
      schemaVersion: 1
    }));
  await check('bank aggregate cannot be incremented without matching private report', 'deny',
    () => setDoc(doc(salaryReporterTwo, 'salaryLiveStats', '2026-12_PEOPLES'), {
      monthKey: '2026-12',
      bankCode: 'PEOPLES',
      receivedCount: 1,
      updatedAt: serverTimestamp(),
      schemaVersion: 1
    }));
  await check('employee cannot alter an existing salary report', 'deny',
    () => updateDoc(salaryReportRef, { bankCode: 'PEOPLES' }));
  await check('employee cannot delete their salary report', 'deny',
    () => deleteDoc(salaryReportRef));
  await check('administrator can publish a monthly salary status', 'allow',
    () => setDoc(doc(admin, 'salaryLiveAdminStatus', '2026-12'), {
      monthKey: '2026-12',
      status: 'bank_processing',
      note: 'Synthetic test status',
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
      schemaVersion: 1
    }));
  await check('signed-in employees can read administrator salary status', 'allow',
    () => getDoc(doc(salaryReporter, 'salaryLiveAdminStatus', '2026-12')));
  await check('non-admin cannot publish monthly salary status', 'deny',
    () => setDoc(doc(salaryReporter, 'salaryLiveAdminStatus', '2027-01'), {
      monthKey: '2027-01',
      status: 'completed',
      note: '',
      updatedBy: 'salary-reporter',
      updatedAt: serverTimestamp(),
      schemaVersion: 1
    }));

  console.log('PASS all ' + passed + ' Firestore Security Rules Emulator checks.');
  assert.ok(passed >= 25, 'Expected the full Firestore rules test suite to run.');
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (environment) await environment.cleanup();
  });
