#!/usr/bin/env node
// Regression tests for bounded IndexedDB startup and safe app boot recovery.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { TextEncoder, TextDecoder } = require('node:util');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const vaultSource = fs.readFileSync(path.join(root, 'www', 'vault.js'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

assert.equal(packageJson.version, '3.6.59', 'package version must match startup fix');
assert.ok(app.trimEnd().endsWith("</html>"), 'HTML must not contain appended source text after the document.');
for (const scriptPath of [
  "./lab01-duty-roster-engine.js", "./lab01-duty-roster-app.js",
  "./sally-auto-learning.js", "./railway-profile-integration.js",
  "./railway-salary-reference.js", "./railway-ot-holiday-engine.js",
  "./railway-ot-holiday-advisor.js", "./railway-roadmap-pages.js",
  "./railway-holiday-calendar.js", "./railway-roadmap-engine.js",
  "./railway-roadmap-app.js", "./app-navigation.js"
]) {
  const count = app.split('<script src="' + scriptPath + '"').length - 1;
  assert.equal(count, 1, 'App module must be loaded exactly once: ' + scriptPath);
}
assert.match(app, /application-version" content="3\.6\.59"/, 'HTML metadata must match package version');
assert.match(app, /Object\.assign\(window,\{[\s\S]*?onboardingShowStep[\s\S]*?finishPremiumOnboarding[\s\S]*?showLegalDocument[\s\S]*?\}\)/, 'onboarding inline handlers must be exposed on window for Android WebView');
assert.match(vaultSource, /DB_OPEN_TIMEOUT_MS\s*=\s*\d+/);
assert.match(vaultSource, /DB_READ_TIMEOUT_MS\s*=\s*\d+/);
assert.match(vaultSource, /DB_WRITE_TIMEOUT_MS\s*=\s*\d+/);
assert.match(vaultSource, /Secure storage write did not finish in time/);
assert.match(vaultSource, /request\.onblocked\s*=/, 'blocked database opens must be observed');
assert.match(vaultSource, /db\.onversionchange\s*=/, 'old database connections must close during upgrades');
assert.match(vaultSource, /tx\.onerror\s*=/, 'transaction errors must reject the read');
assert.match(vaultSource, /tx\.onabort\s*=/, 'transaction aborts must reject the read');

const inlineScripts = [...app.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]))
  .map(match => match[2]);
const mainScript = inlineScripts.find(source =>
  source.includes('async function startApp(){') && source.includes('function initSally(){')
);
assert(mainScript, 'could not locate the executable main app script');
const startupStart = mainScript.indexOf('async function startApp(){');
const startupEnd = mainScript.indexOf('async function unlockVaultAtStartup()', startupStart);
assert(startupStart >= 0 && startupEnd > startupStart, 'could not locate startApp');
const startup = mainScript.slice(startupStart, startupEnd);
assert.match(startup, /await window\.SalaryProVault\.isEnabled\(\)/);
assert.match(startup, /if\(vaultMarker\)[\s\S]*?showVaultUnlockPrompt\(/, 'a marked encrypted vault must show the unlock prompt before IndexedDB verification');
assert.match(startup, /const showVaultUnlockPrompt[\s\S]*?vaultBootPending=true/, 'vault unlock must remain pending until the user unlocks the encrypted data');
assert.match(startup, /legacy_local_fallback/, 'an unmarked legacy local app must use the device-confirmed startup fallback');
assert.match(startup, /await completeAppStartup\(\)/, 'a failed optional vault probe must not strand an unencrypted local app at the boot gate');
assert.match(startup, /Encrypted vault data was not changed/, 'fallback must clearly preserve encrypted vault data');
assert.match(mainScript, /function showStartupStorageRecovery\(/);
assert.match(mainScript, /function retrySalaryProStartup\(/);
assert.match(mainScript, /if\(startupStorageUnverified\)throw new Error/,
  'salary record writes must be blocked while the secure storage state is uncertain');
assert.match(mainScript, /if\(startupStorageUnverified\)return false/,
  'local-only record writes must be blocked while storage verification is pending');
assert.match(mainScript, /async function backup\(\)[\s\S]*?if\(startupStorageUnverified\)/,
  'backup export must not claim to include an unverified encrypted vault');
assert.match(mainScript, /function restoreBackup\(ev\)[\s\S]*?if\(startupStorageUnverified\)/,
  'restore must be blocked while secure storage is unverified');

assert.match(mainScript, /Retry secure storage check/);
assert.match(app, /salaryProBootWatchdog/);
assert.match(app, /WAIT_MS=18000/);
assert.match(app, /Your saved records have not been deleted or overwritten/);
assert.match(startup, /if\(vaultMarker\)[\s\S]*?showVaultUnlockPrompt\([\s\S]*?return;[\s\S]*?await window\.SalaryProVault\.isEnabled\(\)/,
  'a persisted vault marker must open the unlock dialog before any IndexedDB probe');
const startupCall = mainScript.lastIndexOf('startApp();');
const sallyCall = mainScript.lastIndexOf('initSally();');
assert(startupCall >= 0 && sallyCall > startupCall, 'core startup must run before optional Sally initialization');
assert.match(mainScript, /sally\.initialization\.failed/, 'Sally startup errors must be isolated');
assert.match(mainScript, /app\.preferences\.initialization\.failed/, 'preference startup errors must be isolated');

function loadVault(fakeIndexedDB) {
  const fastSource = vaultSource
    .replace(/const DB_OPEN_TIMEOUT_MS = \d+;/, 'const DB_OPEN_TIMEOUT_MS = 25;')
    .replace(/const DB_READ_TIMEOUT_MS = \d+;/, 'const DB_READ_TIMEOUT_MS = 25;');
  const values = new Map();
  const sandbox = {
    window: {},
    indexedDB: fakeIndexedDB,
    localStorage: {
      getItem(key) { return values.has(key) ? values.get(key) : null; },
      setItem(key, value) { values.set(key, String(value)); },
      removeItem(key) { values.delete(key); }
    },
    TextEncoder, TextDecoder, setTimeout, clearTimeout, console,
    Uint8Array, ArrayBuffer, Date, structuredClone,
    btoa(value) { return Buffer.from(value, 'binary').toString('base64'); },
    atob(value) { return Buffer.from(value, 'base64').toString('binary'); }
  };
  vm.runInNewContext(fastSource, sandbox, { filename: 'vault.js' });
  return { vault: sandbox.window.SalaryProVault, values };
}

async function verifyStartupFallback(markerValue, isEnabled = async () => { throw new Error('IndexedDB probe failed'); }) {
  let completed = false;
  let vaultDialogShown = false;
  let isEnabledCalled = false;
  const status = { textContent: '' };
  const dialog = { open: false, showModal() { this.open = true; vaultDialogShown = true; } };
  const sandbox = {
    window: {
      SalaryProVault: { isEnabled: async () => { isEnabledCalled = true; return isEnabled(); } },
      SalaryProDiagnostics: { record() {}, recordError() {} }
    },
    localStorage: { getItem(key) { return key === 'salaryProVaultEnabled' ? markerValue : null; } },
    document: {
      querySelector() { return null; },
      getElementById(id) { return id === 'vaultUnlockDialog' ? dialog : id === 'vaultUnlockStatus' ? status : null; }
    },
    completeAppStartup: async () => { completed = true; },
    loadFirebase: async () => true,
    showStartupStorageRecovery() { throw new Error('Unexpected startup recovery gate'); },
    startupDataError: '',
    startupStorageUnverified: false,
    vaultBootPending: false,
    console,
    Promise,
    setTimeout,
    clearTimeout
  };
  vm.createContext(sandbox);
  vm.runInContext(startup + '\nglobalThis.__startApp = startApp;', sandbox);
  await sandbox.__startApp();
  return {
    completed,
    vaultDialogShown,
    status: status.textContent,
    isEnabledCalled,
    startupStorageUnverified: sandbox.startupStorageUnverified,
    startupDataError: sandbox.startupDataError
  };
}

async function main() {
  const legacyFallback = await verifyStartupFallback(null);
  assert.equal(legacyFallback.completed, true,
    'an IndexedDB probe failure without a vault marker must still open the existing local app');
  assert.equal(legacyFallback.vaultDialogShown, false,
    'legacy local startup must not show the encrypted vault unlock dialog');
  assert.equal(legacyFallback.startupStorageUnverified, true,
    'the legacy fallback must remain read-only until the secure storage check succeeds');
  assert.match(legacyFallback.startupDataError, /safe read-only mode/);
  const protectedVault = await verifyStartupFallback('1', async () => {
    throw new Error('The IndexedDB probe must not run while a persisted vault marker exists');
  });
  assert.equal(protectedVault.completed, false,
    'a marked encrypted vault must not bypass encryption');
  assert.equal(protectedVault.vaultDialogShown, true,
    'a marked encrypted vault must show its unlock dialog immediately');
  assert.equal(protectedVault.isEnabledCalled, false,
    'a persisted vault marker must not wait for IndexedDB before showing unlock controls');
  assert.match(protectedVault.status, /encrypted local data is locked/);

  const discoveredVault = await verifyStartupFallback(null, async () => true);
  assert.equal(discoveredVault.completed, false,
    'an encrypted IndexedDB envelope must still lock the app even if the local marker is absent');
  assert.equal(discoveredVault.vaultDialogShown, true,
    'a discovered encrypted envelope must still show the unlock dialog');
  const blocked = loadVault({
    open() {
      const request = {};
      setTimeout(() => request.onblocked?.(), 0);
      return request;
    }
  });
  await assert.rejects(blocked.vault.isEnabled(), /blocked by another open session/);

  const stalledOpen = loadVault({ open() { return {}; } });
  await assert.rejects(stalledOpen.vault.isEnabled(), /did not respond in time/);

  let dbClosed = false;
  const stalledRead = loadVault({
    open() {
      const readRequest = {};
      const tx = {
        objectStore() { return { get() { return readRequest; } }; },
        abort() { this.onabort?.(); }
      };
      const db = {
        objectStoreNames: { contains() { return true; } },
        transaction() { return tx; },
        close() { dbClosed = true; }
      };
      const openRequest = { result: db };
      setTimeout(() => openRequest.onsuccess?.(), 0);
      return openRequest;
    }
  });
  await assert.rejects(stalledRead.vault.isEnabled(), /read did not finish in time/);
  assert.equal(dbClosed, true, 'database connection must close after a timed-out read');

  const saved = loadVault({
    open() {
      const db = {
        objectStoreNames: { contains() { return true; } },
        transaction() {
          return {
            objectStore() {
              return {
                get() {
                  const readRequest = {};
                  setTimeout(() => {
                    readRequest.result = { format: 'salarypro-vault-v1' };
                    readRequest.onsuccess?.();
                  }, 0);
                  return readRequest;
                }
              };
            }
          };
        },
        close() {}
      };
      const openRequest = { result: db };
      setTimeout(() => openRequest.onsuccess?.(), 0);
      return openRequest;
    }
  });
  assert.equal(await saved.vault.isEnabled(), true, 'a valid encrypted envelope must still be detected');
  assert.equal(saved.values.get('salaryProVaultEnabled'), '1', 'the secure-vault marker must be preserved');
  process.stdout.write('PASS blocked/open/read IndexedDB operations fail within bounded time\n');
  process.stdout.write('PASS a timed-out read closes its database connection\n');
  process.stdout.write('PASS startup never bypasses an uncertain encrypted-vault state\n');
  process.stdout.write('PASS optional Sally and preferences cannot prevent core startup\n');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
