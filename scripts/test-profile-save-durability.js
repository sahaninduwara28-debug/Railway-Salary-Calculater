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
  assert.equal(packageJson.version, '3.6.52');
  assert.match(html, /application-version" content="3\.6\.52"/);
  assert.match(html, /V3\.6\.52/);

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
  const profile = { name:'Test Employee', nic:'199001234567', photo:'https://lh3.googleusercontent.com/a/example-profile=s96-c',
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

  const sanitizer = bodyOf(html, 'function sanitizeProfilePhoto(value){', '\nfunction googleProfilePhotoUrl(account){');
  const sanitizePhoto = vm.runInNewContext(sanitizer + '\nsanitizeProfilePhoto;', { URL });
  const trustedGooglePhoto = 'https://lh3.googleusercontent.com/a/example-profile=s96-c';
  assert.equal(sanitizePhoto(trustedGooglePhoto), trustedGooglePhoto, 'Google-hosted HTTPS profile photos must survive cloud backup normalization.');
  assert.ok(/^data:image\//.test(sanitizePhoto('data:image/jpeg;base64,bG9jYWwtcGhvdG8=')), 'Manually saved image photos must remain supported.');
  assert.equal(sanitizePhoto('https://example.test/photo.jpg'), '', 'Untrusted external photo hosts must be rejected.');
  assert.equal(sanitizePhoto('http://lh3.googleusercontent.com/a/example'), '', 'Google profile photos must use HTTPS.');
  assert.equal(sanitizePhoto('https://lh3.googleusercontent.com.evil.test/a/example'), '', 'Lookalike Google domains must be rejected.');

  const googlePhotoHelper = bodyOf(html, 'function googleProfilePhotoUrl(account){', '\nfunction adoptGoogleProfilePhoto(){');
  const googlePhotoSandbox = { URL };
  vm.createContext(googlePhotoSandbox);
  const getGooglePhoto = vm.runInContext(sanitizer + googlePhotoHelper + '\ngoogleProfilePhotoUrl;', googlePhotoSandbox);
  assert.equal(getGooglePhoto({ photoURL: '', providerData: [{ providerId:'google.com', photoURL:trustedGooglePhoto }] }), trustedGooglePhoto,
    'Google providerData photoURL must be used when the top-level Firebase photoURL is empty.');
  assert.equal(getGooglePhoto({ photoURL:'https://example.test/avatar.jpg' }), '',
    'A non-Google account photo URL must not be adopted as a Google account photo.');

  const adoptHelper = bodyOf(html, 'function adoptGoogleProfilePhoto(){', '\nfunction compressProfilePhotoImage(image){');
  const adoptSandbox = {
    URL, user:{photoURL:trustedGooglePhoto,providerData:[]}, state:{profile:{name:'Employee'}},
    persist(){return true}
  };
  vm.createContext(adoptSandbox);
  const adoptGooglePhoto = vm.runInContext(sanitizer + googlePhotoHelper + adoptHelper + '\nadoptGoogleProfilePhoto;', adoptSandbox);
  assert.equal(adoptGooglePhoto(), true, 'A Google account photo should be adopted and saved when no manual photo exists.');
  assert.equal(adoptSandbox.state.profile.photo, trustedGooglePhoto);
  const manualPhoto = 'data:image/jpeg;base64,bWFudWFsLXBob3Rv';
  adoptSandbox.state.profile.photo = manualPhoto;
  assert.equal(adoptGooglePhoto(), false, 'An existing manually selected photo must not be overwritten.');
  assert.equal(adoptSandbox.state.profile.photo, manualPhoto);

  const loadProfile = bodyOf(html, 'function loadProfile(){', '\nasync function saveProfile()');
  const fillGate = bodyOf(html, 'function fillGate(){', '\nasync function saveGate()');
  assert.match(loadProfile, /hydrateFromCurrentState\?\.\('p'\)/);
  assert.match(fillGate, /hydrateFromCurrentState\?\.\('g'\)/);
  const saveProfile = bodyOf(html, 'async function saveProfile(){', '\nasync function clearProfile()');
  const saveGate = bodyOf(html, 'async function saveGate(){', '\nfunction adoptGoogle()');
  assert.match(saveProfile, /await persistAndConfirm\(\)/);
  assert.match(saveGate, /await persistAndConfirm\(\)/);
  assert.match(saveProfile, /if\(!p\.photo&&user\)p\.photo=googleProfilePhotoUrl\(user\)/);
  assert.match(saveGate, /if\(!p\.photo&&user\)p\.photo=googleProfilePhotoUrl\(user\)/);
  assert.match(html, /authStateInitialized&&googleProfilePhotoUrl\(user\)/, 'A confirmed late Google photo may complete the saved profile gate.');
  assert.match(html, /authMod\.reload\(u\)/, 'Firebase should refresh delayed Google profile metadata.');

  // A Google photo may satisfy the required-photo rule before startup falls back.
  // Once the profile gate appears after an auth timeout, a late photo must not
  // dismiss it without an explicit Save; an already saved local photo remains valid.
  assert.match(html, /profileStartupAuthOfflineFallback=true/);
  const photoHelpers = bodyOf(html, 'function sanitizeProfilePhoto(value){', '\nfunction adoptGoogleProfilePhoto(){');
  const photoValidation = bodyOf(html, 'function profilePhotoError(p,photoCandidate){', '\nfunction profileError(p)');
  const photoSandbox = {
    URL,
    user: { photoURL: 'https://lh3.googleusercontent.com/a/example-profile=s96-c' },
    authStateInitialized: false,
    profileStartupAuthOfflineFallback: false
  };
  vm.createContext(photoSandbox);
  const validatePhoto = vm.runInContext(photoHelpers + '\n' + photoValidation + '\nprofilePhotoError;', photoSandbox);
  assert.match(validatePhoto({}), /Profile photo is required/, 'Unconfirmed Google photo must not bypass Firebase auth restoration');
  photoSandbox.profileStartupAuthOfflineFallback = true;
  photoSandbox.authStateInitialized = true;
  assert.equal(validatePhoto({}), '', 'A late Google photo is accepted once Firebase confirms the signed-in account');
  assert.equal(validatePhoto({ photo: 'data:image/jpeg;base64,local-photo' }), '', 'A saved local photo remains valid after offline fallback');

  assert.match(profileModule, /if\(!data\)return \{\}/);
  assert.match(profileModule, /function hydrateFromCurrentState\(prefix\)/);
  assert.match(profileModule, /ready:false,hydrate,hydrateFromCurrentState,capture/);
  assert.match(salaryModule, /function matchProfileDesignation\(database, profile\)/);
  assert.match(salaryModule, /setCurrentProfileDesignation\(database\)/);
  assert.match(sw, /CACHE_NAME\s*=\s*'salary-pro-v3-6-shell-\d+/);
  assert.match(sw, /\.\/tailwind\.css/, 'The updated app shell must precache the local Tailwind bundle');
  assert.match(sw, /\.\/i18n\.js/);
  assert.match(workflow, /test-profile-save-durability\.js/);

  console.log('PASS: local profile save is read back and verified');
  console.log('PASS: encrypted profile save awaits durable IndexedDB confirmation');
  console.log('PASS: Google account photo URL is retained in the saved profile');
  console.log('PASS: Railway selectors re-hydrate after vault restore and Profile Gate refresh');
  console.log('PASS: early/unready Railway selector capture cannot blank saved employment details');
  console.log('PASS: Salary Scale Finder supports exact Profile ID/name bridge and auto-loads saved designation');
  console.log('PASS: app shell cache and V3.6.52 metadata are updated');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
