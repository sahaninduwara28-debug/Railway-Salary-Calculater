#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');

const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const appVersion = html.match(/<meta name="application-version" content="([^"]+)"/)?.[1];
assert.equal(appVersion, packageJson.version,
  'HTML application version must match package.json; update tests dynamically when the app version changes.');
assert.match(html, /<option value="0"(?: data-i18n="settings\.pages\.lockImmediately")?>Immediately · App goes to background<\/option>/);
assert.match(html, /if \(minutes === 0\) return;/, 'Immediate must be background-only, not a foreground timeout');
assert.match(html, /FLAG_SECURE blocks screenshots, screen recording and Recent Apps previews/);
assert.match(html, /id="screenCaptureProtectionToggle"/);
assert.match(html, /function isScreenCaptureProtectionEnabled\(\)[\s\S]*?return localStorage.getItem\(SCREEN_CAPTURE_PROTECTION_KEY\)!=='0'/);
assert.match(html, /function toggleScreenCaptureProtection\(enabled\)[\s\S]*?setProtectionEnabled\(!!enabled\)/);
assert.match(html, /window\.addEventListener\('salaryProAppBackground'/);
assert.match(html, /window\.addEventListener\('salaryProAppForeground'/);
assert.match(html, /window\.addEventListener\('salaryProAppConfigurationChanged'/);
assert.match(html, /function finishAppUnlock\(\)[\s\S]*?removeItem\('salaryProAppBackgroundAt'\)/);
assert.match(html, /if \(isAppLockEnabled\(\)\)[\s\S]*?lockOverlay\.classList\.remove\('hidden'\)/);

const start = html.indexOf('const SALARY_PRO_BACKGROUND_AT_KEY');
const end = html.indexOf('function derToRaw', start);
assert(start >= 0 && end > start, 'Native Android lifecycle bridge handlers must exist');
const local = new Map();
const events = {};
let appLockEnabled = true, autoLockEnabled = true, minutes = 0, locked = false, bioBusy = false;
let lockCalls = [], biometricCalls = 0, autoLockSchedules = 0, renders = 0, cancelled = 0;
const shell = { style: { visibility: 'visible' } };
const context = {
  localStorage: {
    getItem: key => local.has(key) ? local.get(key) : null,
    setItem: (key, value) => local.set(key, String(value)),
    removeItem: key => local.delete(key)
  },
  Date,
  clearTimeout: () => {},
  autoLockTimer: null,
  bioBusy,
  appReady: true,
  document: { getElementById: id => id === 'appShell' ? shell : null },
  lockOverlay: { classList: { contains: value => value === 'hidden' ? !locked : false, remove: () => { locked = true; } } },
  isAppLockEnabled: () => appLockEnabled,
  isAutoLockEnabled: () => autoLockEnabled,
  getAutoLockMinutes: () => minutes,
  getBio: () => ({ native: true }),
  lockApp: reason => { lockCalls.push(reason); locked = true; },
  scheduleBiometricAutoUnlock: () => { biometricCalls++; },
  scheduleAutoLock: () => { autoLockSchedules++; },
  cancelBiometricAutoUnlock: () => { cancelled++; },
  renderLockSettings: () => { renders++; },
  window: {
    SalaryProDiagnostics: { record: () => {} },
    addEventListener: (name, fn) => { events[name] = fn; }
  }
};
vm.createContext(context);
vm.runInContext(html.slice(start, end) + '\nglobalThis.__handlers={handleSalaryProAppBackground,handleSalaryProAppForeground,handleSalaryProConfigurationChanged};', context);

// Immediately: leaving the app locks, and returning never shows Dashboard before unlock.
context.__handlers.handleSalaryProAppBackground();
assert.equal(lockCalls.length, 1);
assert.equal(lockCalls[0], 'background-immediate');
assert.equal(locked, true);
assert.ok(local.has('salaryProAppBackgroundAt'));
context.__handlers.handleSalaryProAppForeground();
assert.equal(shell.style.visibility, 'hidden');
assert.equal(biometricCalls, 1);
assert.equal(local.has('salaryProAppBackgroundAt'), false);

// Fallback: if background event is missed but timestamp exists, resume locks immediately.
locked = false;
minutes = 0;
local.set('salaryProAppBackgroundAt', String(Date.now()));
context.__handlers.handleSalaryProAppForeground();
assert.equal(lockCalls.at(-1), 'background-resume-fallback');
assert.equal(locked, true);

// Delayed Auto Lock: background does not force immediate lock; resume recalculates inactivity.
locked = false;
minutes = 5;
local.clear();
autoLockSchedules = 0;
context.__handlers.handleSalaryProAppBackground();
assert.equal(lockCalls.length, 2, 'Five-minute setting must not lock immediately in background');
context.__handlers.handleSalaryProAppForeground();
assert.equal(autoLockSchedules, 1, 'Returning to foreground must recalculate the inactivity timer');

// Rotation: if the lock screen is already shown, the shell remains hidden and settings refresh.
locked = true;
shell.style.visibility = 'visible';
context.__handlers.handleSalaryProConfigurationChanged();
assert.equal(shell.style.visibility, 'hidden');
assert.equal(locked, true);
assert.equal(renders, 1);
assert.equal(cancelled, 1);

console.log('PASS Immediate Auto Lock triggers on app background only');
console.log('PASS Resume fallback and biometric/PIN lock screen retention');
console.log('PASS Timed Auto Lock preserves existing inactivity durations');
console.log('PASS Rotation keeps the active lock screen visible over the hidden app shell');
