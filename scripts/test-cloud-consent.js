#!/usr/bin/env node
// Exercise the production Cloud Sync guard with isolated account/consent state.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const firestoreRules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
const start = html.indexOf('function assertCloudSyncAllowed(');
const end = html.indexOf('\nfunction renderCloudConsent', start);
if (start < 0 || end < 0) throw new Error('Could not locate production Cloud Sync guard');
const source = html.slice(start, end) + '\nglobalThis.__guard = assertCloudSyncAllowed; globalThis.__encryptedUploadGuard = assertEncryptedCloudBackupAllowed;';
const store = new Map();
const context = {
  user: { uid: 'user-A' },
  localStorage: { getItem: key => store.get(key) ?? null },
  isCloudConsentAccepted: uid => store.get('consent:' + uid) === true
};
vm.createContext(context);
vm.runInContext(source, context);
const guard = context.__guard;
const encryptedUploadGuard = context.__encryptedUploadGuard;
let passed = 0;
function check(name, fn) { fn(); passed++; process.stdout.write('PASS ' + name + '\\n'); }
function denied(fn) { assert.throws(fn, /Cloud Sync consent or signed-in account changed|Automatic Cloud Sync is disabled/); }

check('Sally AI usage rule matches the shared model constant used by app generation and telemetry', () => {
  const appModel = html.match(/const SALLY_GEMINI_MODEL='([^']+)'/);
  const fallbackModel = html.match(/const SALLY_GEMINI_FALLBACK_MODEL='([^']+)'/);
  const ruleModels = firestoreRules.match(/data\.model in \[([^\]]+)\]/);
  const usageStart = html.indexOf('async function recordSallyGeminiUsage(');
  const usageEnd = html.indexOf('async function sallyAskCloudAI(', usageStart);
  assert(appModel, 'A shared primary Sally Gemini model constant must be present');
  assert(fallbackModel, 'A shared fallback Sally Gemini model constant must be present');
  assert(ruleModels, 'Firestore must constrain the allowed Sally usage models');
  assert(usageStart >= 0 && usageEnd > usageStart, 'Sally usage transaction must be present');
  const usageSource = html.slice(usageStart, usageEnd);
  assert.match(html, /model:SALLY_GEMINI_MODEL/, 'Gemini generation must use the shared primary model constant');
  assert.match(usageSource, /modelUsed=SALLY_GEMINI_MODEL/, 'Usage telemetry must default to the primary model');
  assert.equal((usageSource.match(/model:modelUsed/g) || []).length, 2,
    'Both new and existing daily usage documents must record the model that actually responded');
  const allowedModels = [...ruleModels[1].matchAll(/'([^']+)'/g)].map(match => match[1]).sort();
  assert.deepEqual(allowedModels, [appModel[1], fallbackModel[1]].sort(),
    'Firestore must allow only the primary and fallback model constants');
});

store.set('consent:user-A', true);
store.set('salaryProAutoSync', '1');
check('valid active account and consent are accepted', () => guard('user-A'));
check('another account cannot use this consent', () => denied(() => guard('user-B')));
check('missing consent blocks cloud operations', () => {
  store.delete('consent:user-A');
  denied(() => guard('user-A'));
  store.set('consent:user-A', true);
});
check('changed active account blocks cloud operations', () => {
  context.user = { uid: 'user-B' };
  denied(() => guard('user-A'));
  context.user = { uid: 'user-A' };
});
check('Auto Sync disabled blocks queued automatic uploads', () => {
  store.set('salaryProAutoSync', '0');
  denied(() => guard('user-A', true));
});
check('Auto Sync disabled does not block explicit manual sync', () => guard('user-A', false));
check('unencrypted local data cannot be uploaded to Cloud Backup', () => {
  store.set('salaryProVaultEnabled', '0');
  assert.throws(() => encryptedUploadGuard(), /Master Password Vault is required/);
});
check('encrypted Vault enables encrypted Cloud Backup upload', () => {
  store.set('salaryProVaultEnabled', '1');
  assert.equal(encryptedUploadGuard(), true);
});


const consentUi = {
  cloudConsentCheck: { checked: false, disabled: false },
  cloudConsentStatus: { textContent: "" },
  autoSyncToggle: { checked: false, disabled: true },
  autoSyncLabel: { textContent: "" },
  cloudStatus: { textContent: "" }
};
const consentValues = new Map();
let queuedCloudSyncs = 0;
const consentContext = {
  user: { uid: "user-A" },
  CLOUD_CONSENT_VERSION: "salarypro-cloud-consent-v1",
  localStorage: {
    getItem: key => consentValues.get(key) ?? null,
    setItem: (key, value) => consentValues.set(key, String(value)),
    removeItem: key => consentValues.delete(key)
  },
  cloudConsentKey: uid => { const accountUid = uid || consentContext.user?.uid; return accountUid ? "salaryProCloudConsent:" + accountUid : null; },
  isCloudConsentAccepted: uid => {
    const accountUid = uid || consentContext.user?.uid;
    const key = accountUid ? "salaryProCloudConsent:" + accountUid : null;
    if (!key) return false;
    try {
      const value = JSON.parse(consentValues.get(key) || "null");
      return !!(value && value.accepted === true &&
        value.version === "salarypro-cloud-consent-v1" && value.uid === accountUid);
    } catch { return false; }
  },
  isVaultEnabled: () => consentValues.get("salaryProVaultEnabled") === "1",
  document: { getElementById: id => consentUi[id] ?? null },
  alert: message => { throw new Error("Unexpected consent alert: " + message); },
  queueCloudSync: () => { queuedCloudSyncs++; },
  renderSyncSettings: () => consentContext.__renderCloudConsent()
};
vm.createContext(consentContext);
const renderStart = html.indexOf("function renderCloudConsent()");
const revokeStart = html.indexOf("\nfunction revokeCloudConsent()", renderStart);
assert.ok(renderStart >= 0 && revokeStart > renderStart,
  "Cloud consent rendering and acceptance functions must exist");
vm.runInContext(html.slice(renderStart, revokeStart) +
  "\nglobalThis.__renderCloudConsent = renderCloudConsent;" +
  "\nglobalThis.__acceptCloudConsent = acceptCloudConsent;",
  consentContext);

check("accepting Cloud Sync consent keeps the saved consent tick ON and enables Auto Sync when the Vault is enabled", () => {
  consentValues.set("salaryProVaultEnabled", "1");
  consentUi.cloudConsentCheck.checked = true;
  consentContext.__acceptCloudConsent();
  const saved = JSON.parse(consentValues.get("salaryProCloudConsent:user-A"));
  assert.equal(saved.accepted, true);
  assert.equal(saved.uid, "user-A");
  assert.equal(consentValues.get("salaryProAutoSync"), "1");
  assert.equal(consentUi.cloudConsentCheck.checked, true,
    "Accepted consent must remain visibly checked after rendering");
  assert.equal(consentUi.cloudConsentCheck.disabled, true,
    "A saved acknowledgement stays checked; withdrawal is through Revoke Cloud Consent");
  assert.equal(consentUi.autoSyncToggle.checked, true,
    "Auto Sync must be enabled when consent is accepted");
  assert.equal(consentUi.autoSyncToggle.disabled, false);
  assert.equal(consentUi.autoSyncLabel.textContent, "On");
  assert.match(consentUi.cloudConsentStatus.textContent, /Consent accepted/);
  assert.match(consentUi.cloudStatus.textContent, /Encrypted Cloud Sync is available/);
  assert.equal(queuedCloudSyncs, 1);
});

check("accepted consent cannot enable Auto Sync while the Vault is OFF", () => {
  consentValues.set("salaryProVaultEnabled", "0");
  consentValues.set("salaryProAutoSync", "1");
  consentContext.__renderCloudConsent();
  assert.equal(consentUi.cloudConsentCheck.checked, true);
  assert.equal(consentUi.autoSyncToggle.checked, false);
  assert.equal(consentUi.autoSyncToggle.disabled, true);
  assert.equal(consentUi.autoSyncLabel.textContent, "Off");
  assert.match(consentUi.cloudConsentStatus.textContent, /uploads are paused/);
});
check("rendering after consent revocation clears the tick and blocks Auto Sync", () => {
  consentValues.delete("salaryProCloudConsent:user-A");
  consentValues.set("salaryProAutoSync", "0");
  consentContext.__renderCloudConsent();
  assert.equal(consentUi.cloudConsentCheck.checked, false);
  assert.equal(consentUi.cloudConsentCheck.disabled, false,
    "The user can acknowledge consent again after revocation");
  assert.equal(consentUi.autoSyncToggle.checked, false);
  assert.equal(consentUi.autoSyncToggle.disabled, true);
  assert.equal(consentUi.autoSyncLabel.textContent, "Off");
});

const queueStart = html.indexOf("function queueCloudSync()");
const queueEnd = html.indexOf("\nfunction persistLocalOnly", queueStart);
assert.ok(queueStart >= 0 && queueEnd > queueStart, "Automatic Cloud Sync handler must exist");
const queueSource = html.slice(queueStart, queueEnd);
assert.ok(queueSource.includes("localStorage.getItem('salaryProVaultEnabled')!=='1'"),
  "Automatic Cloud Sync must stop when the Master Password Vault is OFF.");
assert.ok(queueSource.includes("if(localStorage.getItem('salaryProVaultEnabled')!=='1')"),
  "Automatic Cloud Sync must stop immediately when the Vault is OFF.");
assert.ok(!queueSource.includes("setDoc(ref,{state:normalizeState(state)"),
  "Automatic Cloud Sync must never upload unencrypted local state.");

const syncStart = html.indexOf("async function cloudSync()");
const syncEnd = html.indexOf("// Optional OTP preference", syncStart);
assert.ok(syncStart >= 0 && syncEnd > syncStart, "Manual Cloud Sync handler must exist");
const manualSyncSource = html.slice(syncStart, syncEnd);
const uploadStart = manualSyncSource.indexOf("const upload=async()=>{");
const uploadEnd = manualSyncSource.indexOf("\n  };", uploadStart);
assert.ok(uploadStart >= 0 && uploadEnd > uploadStart, "Manual upload closure must exist");
const uploadSource = manualSyncSource.slice(uploadStart, uploadEnd);
assert.ok(uploadSource.includes("assertEncryptedCloudBackupAllowed()"),
  "Manual cloud backup uploads must require the encrypted Vault.");
assert.ok(!uploadSource.includes("setDoc(ref,{state:"),
  "Manual cloud uploads must never write a plain state payload.");
process.stdout.write('\\n' + passed + ' Cloud Sync consent guard tests passed.\\n');
