'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const profileModule = fs.readFileSync(path.join(root, 'www/railway-profile-integration.js'), 'utf8');
const salaryModule = fs.readFileSync(path.join(root, 'www/railway-salary-reference.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'www/sw.js'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/android-apk.yml'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

function bodyOf(source, start, end) {
  const from = source.indexOf(start);
  assert.ok(from >= 0, 'Missing source block: ' + start);
  const to = source.indexOf(end, from);
  assert.ok(to > from, 'Missing end marker after: ' + start);
  return source.slice(from, to);
}

(async () => {
  assert.equal(packageJson.version, '3.6.50');
  assert.match(html, /application-version" content="3\.6\.50"/);
  assert.match(html, /V3\.6\.50/);

  const confirm = bodyOf(html, 'async function persistAndConfirm(){', 'let cloudTimer=');
  assert.match(confirm, /localStorage\.getItem\('salaryProUltimate'\)/);
  assert.match(confirm, /JSON\.parse\(raw\)/);
  assert.match(confirm, /savedState\.profile/);
  assert.match(confirm, /await vaultSaveQueue/);
  assert.match(confirm, /salaryProVaultEnabled/);

  // Execute the actual extracted persistence-confirmation function against a mock store.
  const map = new Map();
  const localStorage = {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); }
  };
  const profile = { name:'Sahan Induwara', nic:'200130202939', photo:'https://example.test/photo.jpg',
    railwayDesignationId:'POST-RTMA-ELEC', railwayDesignationName:'Railway Technical Management Assistant (Electrical)' };
  const state = { profile };
  let vaultSaveQueue = Promise.resolve(true);
  let shouldWrite = true;
  function persist() {
    if (!shouldWrite) return true;
    localStorage.setItem('salaryProUltimate', JSON.stringify(state));
    return true;
  }
  const sandbox = {
    localStorage, state, persist, vaultSaveQueue,
    window:{},
    document:{getElementById(){return null;}},
    console:{error(){}},
    JSON, Promise, Error
  };
  vm.createContext(sandbox);
  const fn = vm.runInContext(confirm + '\npersistAndConfirm;', sandbox);
  map.set('salaryProVaultEnabled','0');
  assert.equal(await fn.call(sandbox), true, 'A read-back verified local profile save must pass');
  map.delete('salaryProUltimate');
  shouldWrite = false;
  assert.equal(await fn.call(sandbox), false, 'A write that was not readable must fail verification');

  // Vault mode waits for the asynchronous IndexedDB update result.
  map.set('salaryProVaultEnabled','1');
  shouldWrite = true;
  sandbox.window.SalaryProVault = { isUnlocked:()=>true };
  sandbox.vaultSaveQueue = Promise.resolve(true);
  assert.equal(await fn.call(sandbox), true, 'Confirmed encrypted vault save must pass');
  sandbox.vaultSaveQueue = Promise.resolve(false);
  assert.equal(await fn.call(sandbox), false, 'Unconfirmed encrypted vault save must fail');

  const loadProfile = bodyOf(html, 'function loadProfile(){', '\nasync function saveProfile()');
  const fillGate = bodyOf(html, 'function fillGate(){', '\nasync function saveGate()');
  assert.match(loadProfile, /hydrateFromCurrentState\?\.\('p'\)/);
  assert.match(fillGate, /hydrateFromCurrentState\?\.\('g'\)/);
  const saveProfile = bodyOf(html, 'async function saveProfile(){', '\nasync function clearProfile()');
  const saveGate = bodyOf(html, 'async function saveGate(){', '\nfunction adoptGoogle()');
  assert.match(saveProfile, /await persistAndConfirm\(\)/);
  assert.match(saveGate, /await persistAndConfirm\(\)/);
  assert.match(saveProfile, /if\(!p\.photo&&user&&user\.photoURL\)p\.photo=user\.photoURL/);
  assert.match(saveGate, /if\(!p\.photo&&user&&user\.photoURL\)p\.photo=user\.photoURL/);

  // Firebase Auth restoration must be independent from slow optional AI/App Check setup.
  const firebaseBootstrap = bodyOf(html, 'async function loadFirebase(){', 'async function retrySallyAppCheckForCloudAI');
  const authListenerAt = firebaseBootstrap.indexOf('authMod.onAuthStateChanged(auth');
  const aiImportAt = firebaseBootstrap.indexOf("import('https://www.gstatic.com/firebasejs/12.8.0/firebase-ai.js')");
  const appCheckImportAt = firebaseBootstrap.indexOf("import('https://www.gstatic.com/firebasejs/12.8.0/firebase-app-check.js')");
  const appCheckTokenAt = firebaseBootstrap.indexOf('window.FirebaseAppCheck.getToken({forceRefresh:true})');
  assert.ok(authListenerAt >= 0, 'Initial Firebase Auth listener must be registered');
  assert.ok(aiImportAt > authListenerAt, 'Sally AI import must not delay initial Auth restoration');
  assert.ok(appCheckImportAt > authListenerAt, 'App Check import must not delay initial Auth restoration');
  assert.ok(appCheckTokenAt > authListenerAt, 'Native App Check token acquisition must not delay initial Auth restoration');
  assert.match(html, /let profileStartupAuthOfflineFallback=false/);
  assert.match(html, /reason==='auth-timeout-offline-fallback'\)profileStartupAuthOfflineFallback=true/);
  assert.match(html, /!profileStartupAuthOfflineFallback&&\(typeof user/);
  assert.match(firebaseBootstrap, /firebaseOptionalServicesReady=false/);
  assert.match(firebaseBootstrap, /firebaseOptionalServicesReady=true;if\(user&&isCloudConsentAccepted\(\)\)queueCloudSync\(\)/);

  assert.match(profileModule, /if\(!data\)return \{\}/);
  assert.match(profileModule, /function hydrateFromCurrentState\(prefix\)/);
  assert.match(profileModule, /ready:false,hydrate,hydrateFromCurrentState,capture/);
  assert.match(salaryModule, /function matchProfileDesignation\(database, profile\)/);
  assert.match(salaryModule, /setCurrentProfileDesignation\(database\)/);
  assert.match(sw, /salary-pro-v3-6-shell-31/);
  assert.match(sw, /\.\/i18n\.js/);
  assert.match(workflow, /test-profile-save-durability\.js/);

  console.log('PASS: local profile save is read back and verified');
  console.log('PASS: encrypted profile save awaits durable IndexedDB confirmation');
  console.log('PASS: Google account photo URL is retained in the saved profile');
  console.log('PASS: Firebase Auth listener starts before optional App Check and Sally AI initialization');
  console.log('PASS: late Auth callbacks after offline fallback cannot auto-dismiss Profile Gate');
  console.log('PASS: Railway selectors re-hydrate after vault restore and Profile Gate refresh');
  console.log('PASS: early/unready Railway selector capture cannot blank saved employment details');
  console.log('PASS: Salary Scale Finder supports exact Profile ID/name bridge and auto-loads saved designation');
  console.log('PASS: app shell cache and V3.6.50 metadata are updated');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
