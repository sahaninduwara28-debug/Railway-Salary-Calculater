#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'..','admin','index.html'),'utf8');
const nativeBridge=fs.readFileSync(path.join(__dirname,'..','src','admin-native-auth.js'),'utf8');
assert.match(html,/id="adminLockGate"/);assert.match(html,/id="adminPinSetupForm"/);assert.match(html,/id="adminPinUnlockPanel"/);
assert.match(html,/PBKDF2/);assert.match(html,/iterations:150000/);assert.match(html,/adminOldPinWrap/);
assert.match(html,/Five failed attempts/);assert.match(html,/60000/);
assert.match(html,/navigator\.credentials\.create/);assert.match(html,/navigator\.credentials\.get/);assert.match(html,/userVerification:"required"/);
assert.match(html,/BiometricAuth\.authenticate/);assert.match(nativeBridge,/@aparajita\/capacitor-biometric-auth/);
assert.match(html,/adminAutoLockMinutes/);assert.match(html,/visibilitychange/);assert.match(html,/server-side MFA හෝ data encryption එකක් නොවේ/);
assert.match(html,/async function adminStepUp\(action\)[\s\S]*?getIdTokenResult\(user,true\)[\s\S]*?passkeyFallback:true/);
assert.match(html,/if\(getAdminPinRecord\(\)\)showAdminLock\("unlock"/);assert.match(html,/showAdminLock\("setup"/);
process.stdout.write('PASS Admin local PIN hashing, failure lockout, platform biometric, native biometric and inactivity lock\\n');
