'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const app = read('www/index.html');
const nativePatch = read('scripts/patch-android-security.py');
const vault = read('www/vault.js');
const functions = read('functions/index.js');
const deletionPage = read('public-site/delete-account.html');
const privacy = read('public-site/privacy.html');
const terms = read('public-site/terms.html');


const appVersion = app.match(/<meta name="application-version" content="([^"]+)"/)?.[1];
assert.ok(appVersion, 'The app version metadata must be present.');
assert.ok(app.includes('#settingsPage-security .security-card{') &&
  app.includes('#settingsPage-security .security-action{') &&
  app.includes('#settingsPage-security .ios-switch{'),
  'Security Center iOS glass styling must be present for the current app version.');
assert.ok(app.includes('#settingsPage-security .security-card{'),
  'Security card visual refresh must be scoped to Security & Privacy.');
assert.ok(app.includes('#settingsPage-security .security-action{'),
  'Security action rows must use the refreshed touch-friendly style.');
assert.ok(app.includes('#settingsPage-security .ios-switch{'),
  'Security toggles must use the refreshed iOS switch style.');
for (const id of ['appLockToggle','autoLockToggle','screenCaptureProtectionToggle','otpRecoveryToggle','otpStatus','vaultTotpRecoveryStatus','encryptionStatus']) {
  assert.ok(app.includes('id="'+id+'"'), 'Existing Security Center control must remain: '+id);
}

assert.match(app, /id="screenCaptureProtectionToggle"/, 'Security settings must expose a screen-capture toggle.');
assert.match(app, /function isScreenCaptureProtectionEnabled\(\)[\s\S]*?localStorage\.getItem\(SCREEN_CAPTURE_PROTECTION_KEY\)!=='0'/,
  'Screen-capture protection must default to ON unless the user explicitly turns it off.');
assert.match(app, /function toggleScreenCaptureProtection\(enabled\)[\s\S]*?confirm\('Turn OFF Screen Capture Protection\?/,
  'Turning off protection must warn the user and require confirmation.');
assert.match(app, /window\.SalaryProScreenCapture\.setProtectionEnabled\(!!enabled\)/,
  'The setting must update the native Android preference.');
assert.match(nativePatch, /getBoolean\("screenCaptureProtectionEnabled", true\)/,
  'Android native preferences must default FLAG_SECURE to enabled.');
assert.match(nativePatch, /getWindow\(\)\.clearFlags\(WindowManager\.LayoutParams\.FLAG_SECURE\)/,
  'Turning the setting off must clear FLAG_SECURE.');
assert.match(nativePatch, /putBoolean\("screenCaptureProtectionEnabled", enabled\)/,
  'The native screen-capture preference must persist across app restarts.');
assert.match(nativePatch, /@JavascriptInterface[\s\S]*?setProtectionEnabled\(boolean enabled\)/,
  'Only the app WebView bridge must be able to change the preference.');

assert.match(app, /id="deleteAccountOpenButton"/, 'Account deletion must be discoverable in Settings.');
assert.match(app, /function reauthenticateAccountForDeletion\(\)/, 'Deletion must require fresh identity verification.');
assert.match(app, /getIdTokenResult\(true\)/, 'Deletion must force-refresh Firebase authentication before checking auth age.');
assert.match(app, /function confirmDeleteAccount\(\)[\s\S]*?trim\(\)!=='DELETE'/,
  'Deletion must require explicit typed confirmation.');
assert.match(app, /window\.SalaryProVault\?\.clear\?\.\(\)/,
  'Deletion must clear encrypted vault data from the current device.');
assert.match(app, /window\.SalaryProScreenCapture\?\.setProtectionEnabled\?\.\(true\)/,
  'Deletion must restore screen-capture protection before leaving the app.');
assert.match(app, /Google Account and Google Calendar events are not deleted/,
  'The in-app confirmation must disclose that external Google content is not deleted.');

const deletionFn = functions.slice(functions.indexOf('exports.deleteMyAccount ='), functions.indexOf('// Optional Sally Cloud AI'));
assert.ok(deletionFn.includes("request.data?.confirmation !== 'DELETE'"), 'Server deletion must require typed confirmation.');
assert.ok(deletionFn.includes('request.auth?.token?.auth_time'), 'Server deletion must enforce recent authentication.');
assert.ok(deletionFn.includes('ageSeconds > 5 * 60'), 'Server deletion must enforce a five-minute re-authentication window.');
for (const path of [
  "collection('users').doc(uid)",
  "collection('calendarTokens').doc(uid)",
  "collection('vaultRecoverySettings').doc(uid)",
  "collection('vaultTotpEnrollments').doc(uid)",
  "collection('vaultTotpFactors').doc(uid)",
  "collection('sallyCloudRateLimits').doc(uid)",
  "collection('sallyAiUsage').doc(uid)"
]) assert.ok(deletionFn.includes(path), 'Account deletion must clean ' + path);
assert.ok(deletionFn.includes("collection('vaultRecoveryTokens').where('uid', '==', uid)"),
  'Deletion must clean account recovery tokens.');
assert.ok(deletionFn.includes("collection('vaultOtp').doc(uid + '_email')") &&
  deletionFn.includes("collection('vaultOtp').doc(uid + '_sms')"),
  'Deletion must clean OTP documents.');
assert.ok(deletionFn.includes("collection('salaryLiveReports').listDocuments()") &&
  deletionFn.includes("monthRef.collection('members').doc(uid)"),
  'Deletion must remove private Salary Live member reports without deleting shared aggregates.');
assert.ok(deletionFn.includes('admin.auth().deleteUser(uid)'), 'Deletion must remove Firebase Authentication account.');
assert.ok(deletionFn.includes('targetAccountDeleted: true'), 'Historical account audit targets must be de-identified.');

assert.match(vault, /async function clear\(\)[\s\S]*?objectStore\(STORE\)\.clear\(\)/,
  'Encrypted local IndexedDB vault must expose a clear operation.');
assert.ok(deletionPage.includes('mailto:sahaninduwara28@gmail.com'), 'External deletion page must allow users to submit a deletion request.');
assert.ok(deletionPage.includes('Salary Pro Ultimate'), 'External deletion page must identify the app.');
assert.ok(deletionPage.includes('Google Account'), 'External deletion page must explain Google-account limitations.');
assert.ok(privacy.includes('delete-account.html') && terms.includes('delete-account.html'),
  'Privacy and Terms must link to the external deletion resource.');

console.log('PASS screen-capture protection defaults ON, persists, and can be user-disabled with confirmation');
console.log('PASS account deletion requires recent authentication and explicit user confirmation');
console.log('PASS account deletion removes app-owned Firebase records and Firebase Authentication user');
console.log('PASS current-device encrypted/local data cleanup and external deletion page disclosures are present');
