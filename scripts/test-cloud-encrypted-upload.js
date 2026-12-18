'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');

function extract(source, startMark, endMark, label) {
  const start = source.indexOf(startMark);
  const end = source.indexOf(endMark, start + startMark.length);
  assert.ok(start >= 0 && end > start, 'Could not locate ' + label);
  return source.slice(start, end);
}

const values = new Map([
  ['salaryProVaultEnabled', '0'],
  ['salaryProAutoSync', '1']
]);
const localStorage = {
  getItem: key => values.has(key) ? values.get(key) : null,
  setItem: (key, value) => values.set(key, String(value)),
  removeItem: key => values.delete(key)
};

const guardSource = extract(
  html,
  'function assertCloudSyncAllowed(',
  '\nfunction renderCloudConsent()',
  'Cloud Sync guard'
) + '\nglobalThis.__cloudGuard = assertCloudSyncAllowed;' +
  '\nglobalThis.__encryptedGuard = assertEncryptedCloudBackupAllowed;';

const guardContext = {
  user: { uid: 'synthetic-user-A' },
  startupStorageUnverified: false,
  localStorage,
  isCloudConsentAccepted: uid => uid === 'synthetic-user-A'
};
vm.createContext(guardContext);
vm.runInContext(guardSource, guardContext);

assert.doesNotThrow(() => guardContext.__cloudGuard('synthetic-user-A'));
assert.throws(
  () => guardContext.__encryptedGuard(),
  /Master Password Vault is required/,
  'Unencrypted local state must not be uploaded to Cloud Backup.'
);
values.set('salaryProVaultEnabled', '1');
assert.equal(guardContext.__encryptedGuard(), true);
guardContext.startupStorageUnverified = true;
assert.throws(
  () => guardContext.__cloudGuard('synthetic-user-A'),
  /secure local storage is verified/,
  'The V3.6.58 startup-storage safety gate must remain active.'
);
console.log('PASS encrypted-upload guard and startup-storage safety gate.');

const ui = {
  cloudConsentCheck: { checked: false, disabled: false },
  cloudConsentStatus: { textContent: '' },
  autoSyncToggle: { checked: false, disabled: false },
  autoSyncLabel: { textContent: '' },
  cloudStatus: { textContent: '' }
};
const consentValues = new Map([['salaryProVaultEnabled', '0']]);
let queuedSyncs = 0;
const consentContext = {
  user: { uid: 'synthetic-user-A' },
  CLOUD_CONSENT_VERSION: 'salarypro-cloud-consent-v1',
  localStorage: {
    getItem: key => consentValues.has(key) ? consentValues.get(key) : null,
    setItem: (key, value) => consentValues.set(key, String(value)),
    removeItem: key => consentValues.delete(key)
  },
  cloudConsentKey: uid => 'salaryProCloudConsent:' + (uid || 'synthetic-user-A'),
  isCloudConsentAccepted: uid => {
    const accountUid = uid || 'synthetic-user-A';
    try {
      const consent = JSON.parse(
        consentValues.get('salaryProCloudConsent:' + accountUid) || 'null'
      );
      return !!(
        consent &&
        consent.accepted === true &&
        consent.version === 'salarypro-cloud-consent-v1' &&
        consent.uid === accountUid
      );
    } catch {
      return false;
    }
  },
  document: { getElementById: id => ui[id] || null },
  alert: message => { throw new Error('Unexpected alert: ' + message); },
  queueCloudSync: () => { queuedSyncs += 1; },
  renderSyncSettings: () => consentContext.__renderCloudConsent(),
  Date
};
vm.createContext(consentContext);

const consentFunctions = extract(
  html,
  'function renderCloudConsent()',
  '\nfunction revokeCloudConsent()',
  'Cloud consent functions'
) + '\nglobalThis.__renderCloudConsent = renderCloudConsent;' +
  '\nglobalThis.__acceptCloudConsent = acceptCloudConsent;';
vm.runInContext(consentFunctions, consentContext);

ui.cloudConsentCheck.checked = true;
consentContext.__acceptCloudConsent();
const savedConsent = JSON.parse(
  consentValues.get('salaryProCloudConsent:synthetic-user-A')
);
assert.equal(savedConsent.accepted, true);
assert.equal(consentValues.get('salaryProAutoSync'), '0');
assert.equal(queuedSyncs, 0, 'Consent alone must not queue an unencrypted upload.');
assert.equal(ui.cloudConsentCheck.checked, true);
assert.equal(ui.autoSyncToggle.checked, false);
assert.equal(ui.autoSyncToggle.disabled, true);
assert.match(ui.cloudConsentStatus.textContent, /uploads are paused/);

consentValues.set('salaryProVaultEnabled', '1');
consentContext.__renderCloudConsent();
assert.equal(ui.autoSyncToggle.disabled, false);
assert.equal(ui.autoSyncToggle.checked, false,
  'Enabling the Vault must not silently enable Auto Sync.');
console.log('PASS Cloud Consent is retained while uploads stay paused until Vault encryption is enabled.');

const autoFunctions = extract(
  html,
  'function setAutoSync(enabled)',
  '\nfunction renderSyncSettings()',
  'Auto Sync handler'
) + '\nglobalThis.__setAutoSync = setAutoSync;';
const alerts = [];
consentContext.alert = message => alerts.push(String(message));
vm.runInContext(autoFunctions, consentContext);

consentValues.set('salaryProVaultEnabled', '0');
consentValues.set('salaryProAutoSync', '0');
consentContext.__setAutoSync(true);
assert.equal(consentValues.get('salaryProAutoSync'), '0');
assert.equal(alerts.length, 1);
assert.match(alerts[0], /Master Password Vault first/);

consentValues.set('salaryProVaultEnabled', '1');
consentContext.__setAutoSync(true);
assert.equal(consentValues.get('salaryProAutoSync'), '1');
assert.equal(queuedSyncs, 1);
console.log('PASS Auto Sync cannot be enabled while the Vault is OFF.');

const automaticSync = extract(
  html,
  'function queueCloudSync()',
  '\nfunction persistLocalOnly',
  'automatic Cloud Sync'
);
assert.match(
  automaticSync,
  /if\(localStorage\.getItem\('salaryProVaultEnabled'\)!=='1'\)/,
  'Automatic sync must stop immediately when the Vault is OFF.'
);
assert.match(
  automaticSync,
  /Cloud uploads paused: enable Master Password/,
  'The Vault-off state must be visible to the user.'
);
assert.doesNotMatch(
  automaticSync,
  /setDoc\(ref,\{state:normalizeState\(state\)/,
  'Automatic sync must never upload plaintext application state.'
);

const manualSync = extract(
  html,
  'async function cloudSync(){',
  '// Optional OTP preference',
  'manual Cloud Sync'
);
const manualUpload = extract(
  manualSync,
  'const upload=async()=>{',
  '\n  };',
  'manual upload closure'
);
assert.match(manualUpload, /assertEncryptedCloudBackupAllowed\(\)/);
assert.doesNotMatch(
  manualUpload,
  /setDoc\(ref,\{state:/,
  'Manual sync must never upload a plaintext state payload.'
);
assert.match(
  manualSync,
  /Cloud upload is paused until the Master Password Vault is enabled/,
  'A new manual upload must stop while the Vault is OFF.'
);
assert.match(
  manualSync,
  /Cloud uploads require the Master Password Vault/,
  'A legacy record must not be replaced with a plaintext upload.'
);
assert.match(
  manualSync,
  /const cloudState=cloud\.state/,
  'Restoring an existing legacy cloud backup must remain available.'
);
assert.ok(
  html.includes('New cloud uploads require the Master Password Vault'),
  'The consent disclosure must explain the encryption requirement before acceptance.'
);
console.log('PASS automatic and manual upload paths are encrypted-only; legacy restore remains available.');
console.log('4 Cloud Backup encryption-gate test groups passed.');
