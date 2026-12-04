#!/usr/bin/env node
/**
 * Regression tests for duplicate biometric requests during Android WebView
 * startup/resume. Uses only a fake timer and never opens a real biometric UI.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');

assert.match(
  html,
  /const initialAuthState=!authStateInitialized;authStateInitialized=true;const fresh=u&&!user;user=u;if\(fresh&&!initialAuthState&&isAppLockEnabled\(\)\)lockApp\(\)/,
  'Restoring an existing Firebase session on first callback must not relock an already-unlocked app'
);
assert.match(html, /authStateInitialized=false;fbAppCheckReady=false/, 'Firebase reconfiguration must reset initial auth-state tracking');
assert.match(html, /scheduleBiometricAutoUnlock\(350\)/, 'Startup biometric prompt must use the guarded scheduler');
assert.match(html, /if \(getBio\(\) && appReady\) scheduleBiometricAutoUnlock\(300\)/, 'Returning from background must use the guarded scheduler');
assert.match(html, /if\(getBio\(\)&&appReady\)scheduleBiometricAutoUnlock\(350\)/, 'A newly locked app must use the guarded scheduler');
assert.match(html, /onclick="unlockBio\(\)"/, 'Manual fingerprint retry must remain available');
assert.match(html, /<div id="appBootGate"[^>]*role="status"/, 'A secure boot gate must cover the screen before JavaScript finishes loading');
assert.match(html, /<div id="appShell"[^>]*style="visibility:hidden"/, 'Dashboard and app content must be hidden in the static HTML before startup checks');
assert.match(html, /const lockPending=isAppLockEnabled\(\)&&!lockOverlay\.classList\.contains\('hidden'\);[\s\S]*?appShell\.style\.visibility=lockPending\?'hidden':'visible'/, 'Startup must keep the app shell hidden while App Lock is pending');
assert.match(html, /function finishAppUnlock\(\)[\s\S]*?appShell\.style\.visibility='visible'[\s\S]*?bootGate\.style\.display='none'/, 'Only successful unlock may reveal the app shell');
const vaultUnlockStart=html.indexOf('async function unlockVaultAtStartup(){');
const vaultUnlockEnd=html.indexOf('async function lockVaultForInactivity', vaultUnlockStart);
assert(vaultUnlockStart>=0 && vaultUnlockEnd>vaultUnlockStart, 'Vault startup unlock function must exist');
const vaultUnlockSource=html.slice(vaultUnlockStart,vaultUnlockEnd);
assert.match(vaultUnlockSource, /await completeAppStartup\(\)/, 'Vault unlock must continue through the shared secure startup gate');
assert.doesNotMatch(vaultUnlockSource, /style\.visibility\s*=\s*['"](?:visible|)['"]/, 'Vault unlock must not reveal Dashboard before App Lock is resolved');

const start = html.indexOf('let bioBusy=false,bioAutoPromptTimer=null,bioAutoPromptedForLock=false;');
const end = html.indexOf('const b64u=', start);
assert(start >= 0 && end > start, 'Biometric prompt scheduler source must exist');

const timers = new Map();
let nextTimerId = 1;
let biometricCalls = 0;
let isHidden = false;

const context = {
  appReady: true,
  getBio: () => ({ native: true }),
  document: { get hidden() { return isHidden; } },
  lockOverlay: { classList: { contains: value => value === 'hidden' ? isHidden : false } },
  setTimeout: (fn, delay) => {
    const id = nextTimerId++;
    timers.set(id, { fn, delay });
    return id;
  },
  clearTimeout: id => timers.delete(id),
  unlockBio: () => { biometricCalls++; }
};

const source = html.slice(start, end) + `
globalThis.__bioTest = {
  schedule: scheduleBiometricAutoUnlock,
  cancel: cancelBiometricAutoUnlock,
  resetForNewLock: () => { bioAutoPromptedForLock = false; },
  isPrompted: () => bioAutoPromptedForLock
};
`;
vm.runInNewContext(source, context);

function runNextTimer() {
  const entry = timers.entries().next().value;
  assert(entry, 'Expected a scheduled biometric timer');
  timers.delete(entry[0]);
  entry[1].fn();
}

context.__bioTest.schedule(350);
context.__bioTest.schedule(300);
assert.equal(timers.size, 1, 'Startup and resume events must create only one pending biometric prompt');
runNextTimer();
assert.equal(biometricCalls, 1, 'Only one automatic fingerprint prompt must be requested');
assert.equal(context.__bioTest.isPrompted(), true, 'The current lock episode must be marked as already prompted');

context.__bioTest.schedule(300);
assert.equal(timers.size, 0, 'A second visibility event must not trigger a second automatic prompt');
assert.equal(biometricCalls, 1, 'Automatic retries must not repeat within the same lock episode');

// If the app is unlocked before the timer fires, its delayed prompt must be cancelled by the visibility guard.
context.__bioTest.resetForNewLock();
isHidden = false;
context.__bioTest.schedule(350);
isHidden = true; // app becomes hidden while the timer is pending
runNextTimer();
assert.equal(biometricCalls, 1, 'A delayed prompt must not fire after the app becomes hidden');
isHidden = false;
context.__bioTest.schedule(350);
runNextTimer();
assert.equal(biometricCalls, 2, 'A new lock episode may request one automatic biometric prompt');

context.__bioTest.cancel();
process.stdout.write('PASS restored Firebase auth does not relock after startup biometric unlock\\n');
process.stdout.write('PASS startup/resume events share one automatic biometric prompt per lock episode\\n');
process.stdout.write('PASS manual biometric retry remains available\\n');
