#!/usr/bin/env node
// Regression guard: offline/local app startup must not wait for Firebase network SDKs.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
// UI readiness must not wait for optional auth restoration or notification-plugin work.
const completeStart = html.indexOf('async function completeAppStartup(){');
const completeEnd = html.indexOf('async function startApp(){', completeStart);
assert(completeStart >= 0 && completeEnd > completeStart, 'Could not locate completeAppStartup');
const completeBody = html.slice(completeStart, completeEnd);
assert(!completeBody.includes('await refreshNotificationScheduleOnStartup()'), 'Notification refresh must not block the first usable UI');
assert(completeBody.includes('Promise.resolve().then(()=>refreshNotificationScheduleOnStartup())'), 'Notification refresh must run in the background');
assert(completeBody.includes('app.startup.notification_refresh.failed'), 'Background notification failures must be diagnosed');
assert(completeBody.includes('app.startup.ui_ready'), 'UI readiness timing must be recorded');
assert(!completeBody.includes("if(profileStartupAuthWait&&!authStateInitialized){if(appShell)appShell.style.visibility='hidden'"), 'Profile auth wait must not hide the local app shell');
assert(completeBody.includes("appShell.style.visibility=lockPending?'hidden':'visible'"), 'App Lock must still control shell visibility');

const start = html.indexOf('async function startApp(){');
const end = html.indexOf('async function unlockVaultAtStartup()', start);
assert(start >= 0 && end > start, 'Could not locate startApp');
const body = html.slice(start, end);
const vaultCheck = body.indexOf('window.SalaryProVault.isEnabled()');
const uiStart = body.indexOf('await completeAppStartup()');
const firebase = body.indexOf('scheduleFirebaseStartup()');
assert(vaultCheck >= 0, 'Local vault check must exist');
assert(firebase > vaultCheck, 'Firebase must not be scheduled before the local vault check');
assert(!/await\s+loadFirebase\s*\(/.test(body), 'Startup must not await network Firebase SDK loading');
assert(uiStart > vaultCheck, 'Local UI startup must follow the local vault check');
assert.match(html, /function scheduleFirebaseStartup\(\)[\s\S]*?requestIdleCallback|function scheduleFirebaseStartup\(\)[\s\S]*?setTimeout/,
  'Optional Firebase startup must be deferred to an idle/timeout task.');
assert.match(body, /vaultBootPending=true/, 'Encrypted vault must remain locked pending password unlock');
assert.ok(html.includes('Optional Firebase startup failed:'), 'Optional Firebase failures must be non-fatal and logged.');
process.stdout.write('PASS local vault is checked before optional network initialization\n');
process.stdout.write('PASS app UI starts without awaiting Firebase SDK downloads\n');
process.stdout.write('PASS Firebase startup failures do not block offline app launch\n');
