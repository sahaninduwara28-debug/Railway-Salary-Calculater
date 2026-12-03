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
const source = html.slice(start, end) + '\nglobalThis.__guard = assertCloudSyncAllowed;';
const store = new Map();
const context = {
  user: { uid: 'user-A' },
  localStorage: { getItem: key => store.get(key) ?? null },
  isCloudConsentAccepted: uid => store.get('consent:' + uid) === true
};
vm.createContext(context);
vm.runInContext(source, context);
const guard = context.__guard;
let passed = 0;
function check(name, fn) { fn(); passed++; process.stdout.write('PASS ' + name + '\\n'); }
function denied(fn) { assert.throws(fn, /Cloud Sync consent or signed-in account changed|Automatic Cloud Sync is disabled/); }

check('Sally AI usage rule matches the shared model constant used by app generation and telemetry', () => {
  const appModel = html.match(/const SALLY_GEMINI_MODEL='([^']+)'/);
  const ruleModel = firestoreRules.match(/data\.model == '([^']+)'/);
  const usageStart = html.indexOf('async function recordSallyGeminiUsage(');
  const usageEnd = html.indexOf('async function sallyAskCloudAI(', usageStart);
  assert(appModel, 'A shared Sally Gemini model constant must be present');
  assert(ruleModel, 'Firestore must constrain the Sally usage model');
  assert(usageStart >= 0 && usageEnd > usageStart, 'Sally usage transaction must be present');
  const usageSource = html.slice(usageStart, usageEnd);
  assert.match(html, /model:SALLY_GEMINI_MODEL/, 'Gemini generation must use the shared model constant');
  assert.equal((usageSource.match(/model:SALLY_GEMINI_MODEL/g) || []).length, 2,
    'Both new and existing daily usage documents must be written with the current model');
  assert.equal(ruleModel[1], appModel[1], 'Firestore usage rule and app model constant must match');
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
process.stdout.write('\\n' + passed + ' Cloud Sync consent guard tests passed.\\n');
