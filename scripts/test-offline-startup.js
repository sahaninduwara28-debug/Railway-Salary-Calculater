#!/usr/bin/env node
// Regression guard: offline/local app startup must not wait for Firebase network SDKs.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const start = html.indexOf('async function startApp(){');
const end = html.indexOf('async function unlockVaultAtStartup()', start);
assert(start >= 0 && end > start, 'Could not locate startApp');
const body = html.slice(start, end);
const vaultCheck = body.indexOf('window.SalaryProVault.isEnabled()');
const uiStart = body.indexOf('await completeAppStartup()');
const firebase = body.indexOf('loadFirebase()');
assert(vaultCheck >= 0, 'Local vault check must exist');
assert(firebase > vaultCheck, 'Firebase must not run before the local vault check');
assert(!/await\s+loadFirebase\s*\(/.test(body), 'Startup must not await network Firebase SDK loading');
assert(uiStart > vaultCheck, 'Local UI startup must follow the local vault check');
assert.match(body, /Promise\.resolve\(\)\.then\(\(\)=>loadFirebase\(\)\)/, 'Firebase must be started as a non-blocking background task');
assert.match(body, /vaultBootPending=true/, 'Encrypted vault must remain locked pending password unlock');
assert.match(body, /Optional Firebase startup failed/, 'Optional Firebase failure must be non-fatal');
process.stdout.write('PASS local vault is checked before optional network initialization\n');
process.stdout.write('PASS app UI starts without awaiting Firebase SDK downloads\n');
process.stdout.write('PASS Firebase startup failures do not block offline app launch\n');
