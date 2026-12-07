#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'admin', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, '..', 'admin', 'sw.js'), 'utf8');
const functions = fs.readFileSync(path.join(__dirname, '..', 'functions', 'index.js'), 'utf8');

assert.equal((html.match(/<section\b/g) || []).length, (html.match(/<\/section>/g) || []).length,
  'Admin dashboard section elements must remain balanced');
assert.equal((html.match(/<h2 class="section-title">Cloud Analytics/g) || []).length, 1,
  'Cloud Analytics panel must appear exactly once');
assert.match(html, /id="syncChart"/, 'Cloud Analytics chart must remain present');
assert.match(html, /package\.json/, 'Release instructions must refer to package.json version');
assert.doesNotMatch(html, /v3\.5\.1/, 'Stale release tag example must not remain');
assert.match(sw, /salary-pro-admin-shell-v10/, 'Admin PWA shell cache must be versioned after Passkey UI changes');
assert.match(functions, /exports\.adminListConsentedUsers = onCall[\s\S]*?adminUid !== ADMIN_UID/,
  'Server must enforce admin UID for user listing');
assert.match(functions, /exports\.adminReadUserData = onCall[\s\S]*?adminUid !== ADMIN_UID/,
  'Server must enforce admin UID for private backup reads');

assert.match(functions, /function requireRecentAdminAuth\([\s\S]*?token\?\.auth_time[\s\S]*?maxAgeSeconds/,
  'Sensitive Admin reads must require a recent Firebase authentication session');
assert.match(functions, /exports\.adminReadUserData = onCall[\s\S]*?requireRecentAdminAuth\(request\)/,
  'Private user backup reads must enforce recent Admin authentication');


const listHandler = functions.slice(functions.indexOf('exports.adminListConsentedUsers'), functions.indexOf('exports.startVaultTotpEnrollment'));
assert.match(listHandler, /requireRecentAdminAuth\(request\)/,
  'Admin user directory must require recent authentication');
assert.match(listHandler, /\.where\('privacyConsent\.accepted', '==', true\)/,
  'User directory must query only accepted cloud-consent records');
assert.match(listHandler, /\.where\('privacyConsent\.version', '==', 'salarypro-cloud-consent-v1'\)/,
  'User directory must require the current consent version');
assert.match(listHandler, /\.limit\(pageSize \+ 1\)/,
  'User directory must use bounded pagination');
assert.match(listHandler, /nextCursor/,
  'User directory must return a pagination cursor');
assert.doesNotMatch(listHandler, /\.map\(\(doc\) => \(\{ \.\.\.doc\.data\(\)/,
  'User directory must not return entire Firestore user documents');
assert.match(listHandler, /encryptedBackup: !!record\.encryptedBackup/,
  'User directory may return only an encrypted-backup presence flag');
assert.match(html, /id="loadMoreUsers"/,
  'Admin UI must expose the next user-directory page');
assert.match(html, /result\.data\.state\|\|\{\}/,
  'Selected user data must load through the private read callable');
assert.match(html, /const rows=\[\["UID","Email","Last Sync","Consent"\]\]/,
  'User CSV must be limited to directory metadata');


const adminMfa = functions.slice(functions.indexOf('async function requireAdminMfa'), functions.indexOf('function hmac'));
assert.match(adminMfa, /multiFactor\?\.enrolledFactors/,
  'Backend must inspect the Admin account enrolled MFA factors');
assert.match(adminMfa, /firebase\?\.sign_in_second_factor/,
  'Backend must verify the Firebase second-factor claim');
assert.match(adminMfa, /secondFactor !== 'totp'/,
  'Backend must require a TOTP second factor after enrollment');
assert.match(functions, /exports\.adminListConsentedUsers = onCall[\s\S]*?await requireAdminMfa\(request\)/,
  'User directory must enforce enrolled Admin MFA');
assert.match(functions, /exports\.adminAuditUserAction = onCall[\s\S]*?requireRecentAdminAuth\(request\)[\s\S]*?await requireAdminMfa\(request\)/,
  'Sensitive Admin exports and raw-data views must require recent authentication and MFA');
assert.match(functions, /\['view_raw_data', 'export_user_json'\]/,
  'Admin audit endpoint must allow only explicit raw-view and JSON-export actions');
assert.match(html, /action:"export_user_json"/,
  'JSON export must be recorded server-side before download');
assert.match(html, /action:"view_raw_data"/,
  'Raw data view must be recorded server-side before display');
assert.match(html, /if\(!confirm\(/,
  'JSON export must require explicit confirmation');
assert.match(functions, /exports\.adminReadUserData = onCall[\s\S]*?await requireAdminMfa\(request\)/,
  'Private user data reads must enforce enrolled Admin MFA');

const rules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
assert.match(functions, /accessMode: 'read-only'/,
  'Admin private user-data response must explicitly declare read-only access');
assert.match(html, /READ ONLY[\s\S]*?Editing and deletion are not available/,
  'Admin user details must visibly state that editing and deletion are unavailable');
assert.doesNotMatch(html, /import\\s*\\{[^}]*\\b(updateDoc|setDoc|deleteDoc)\\b/,
  'Admin browser must not import Firestore document mutation methods');
assert.ok(!html.includes('adminUpdateUser') && !html.includes('adminEditUser') && !html.includes('adminDeleteUser'),
  'Admin browser must not expose user edit or delete callable endpoints');
assert.ok(rules.includes('match /users/{userId}') && rules.includes('allow create, update: if signedIn()') && rules.includes('request.auth.uid == userId'),
  'Only the matching signed-in user may create or update their own cloud record');
assert.ok(rules.includes('allow delete: if signedIn() && request.auth.uid == userId'),
  'Only the matching signed-in user may delete their own cloud record');
assert.ok(rules.includes('allow get, list: if signedIn() && request.auth.uid == userId'),
  'Admin direct reads of user documents must remain denied');

assert.match(html, /mfaFactorSelect/,
  'Admin MFA sign-in must let the user choose between enrolled backup authenticators');
assert.match(html, /Add backup Authenticator/,
  'Admin security settings must allow adding a backup authenticator');
assert.match(html, /totp\.length<5/,
  'Admin UI must respect Firebase maximum of five enrolled factors');
assert.match(html, /Registered authenticators/,
  'Admin UI must list registered authenticator labels');
assert.match(html, /TotpMultiFactorGenerator\.generateSecret/,
  'Admin UI must support TOTP enrollment');
assert.match(html, /TotpMultiFactorGenerator\.assertionForEnrollment/,
  'Admin UI must verify the authenticator code before enrollment');
assert.match(html, /getMultiFactorResolver/,
  'Admin UI must resolve MFA sign-in challenges');
assert.match(html, /TotpMultiFactorGenerator\.assertionForSignIn/,
  'Admin UI must complete TOTP sign-in challenges');
assert.match(html, /reauthenticateWithCredential|reauthenticateWithPopup/,
  'Admin MFA enrollment must require re-authentication');
assert.match(html, /await signOut\(auth\)/,
  'Admin must sign out after enrollment and perform a fresh MFA sign-in');
assert.match(html, /if\(enrolledTotp<2\)[\s\S]*?දෙවන backup Authenticator[\s\S]*?else\{[\s\S]*?await signOut\(auth\)/,
  'Admin must remain signed in after the first factor until a backup authenticator is enrolled');


assert.ok(html.includes('projectId:"salary-pro-staging"'),
  'Staging Admin PWA must use the dedicated Firebase staging project');
assert.ok(html.includes('authDomain:"salary-pro-staging.firebaseapp.com"'),
  'Staging Admin PWA must use the staging Auth domain');
assert.ok(html.includes('const ADMIN_UID="dpNXkKRd8Zc2Uwd3xByDlLrRbHW2"'),
  'Staging Admin PWA must authorize only the dedicated staging Admin UID');
assert.ok(functions.includes("const ADMIN_UID = 'dpNXkKRd8Zc2Uwd3xByDlLrRbHW2'"),
  'Staging Functions must authorize only the dedicated staging Admin UID');
assert.ok(functions.includes("const ADMIN_PASSKEY_RP_ID = 'salary-pro-staging.web.app'"),
  'Staging Passkeys must be bound to the staging Hosting RP ID');
assert.ok(functions.includes("const ADMIN_PASSKEY_ORIGIN = 'https://salary-pro-staging.web.app'"),
  'Staging Passkeys must validate only the staging Hosting origin');
assert.ok(!html.includes('1X8eXTwV5Aa1JX8EzgOYdbF7Gpr2') &&
  !functions.includes('1X8eXTwV5Aa1JX8EzgOYdbF7Gpr2'),
  'Staging Admin code must not retain the production Admin UID');
assert.ok(!html.includes('salarypro-admin-1fd86.web.app') &&
  !functions.includes('salarypro-admin-1fd86.web.app'),
  'Staging Admin code must not retain the production Passkey origin');

process.stdout.write('PASS Admin dashboard structure, release guidance, cache version and server authorization guards\n');


const passkeyServer = functions.slice(functions.indexOf('const ADMIN_PASSKEY_RP_ID'), functions.indexOf('function hmac'));
assert.match(passkeyServer, /verifyRegistrationResponse/);
assert.match(passkeyServer, /verifyAuthenticationResponse/);
assert.match(passkeyServer, /requireUserVerification: true/);
assert.match(passkeyServer, /expectedOrigin: ADMIN_PASSKEY_ORIGIN/);
assert.match(passkeyServer, /expectedRPID: ADMIN_PASSKEY_RP_ID/);
assert.match(passkeyServer, /adminPasskeyStepUps/);
assert.match(passkeyServer, /ADMIN_PASSKEY_ACTIONS/);
assert.match(functions, /consumeAdminPasskeyStepUp\(request, 'list_users'\)/);
assert.match(functions, /consumeAdminPasskeyStepUp\(request, 'read_user'\)/);
assert.match(functions, /consumeAdminPasskeyStepUp\(request, 'audit_action'\)/);
assert.match(html, /startAuthentication/);
assert.match(html, /startRegistration/);
assert.match(html, /adminStepUp\("list_users"\)/);
assert.match(html, /adminStepUp\("read_user"\)/);
assert.match(html, /adminStepUp\("audit_action"\)/);
assert.match(html, /Fingerprint \/ Passkey/);
assert.match(functions, /adminPasskeyChallenges/);
assert.match(functions, /adminPasskeys/);
assert.match(functions, /adminPasskeyStepUps/);

assert.match(functions, /request\.data\?\.passkeyFallback === true/,
  'Admin Passkey step-up must retain an explicit Firebase TOTP fallback');
assert.match(html, /passkeyFallback:true/,
  'Admin UI must use the existing TOTP-authenticated session instead of deploying Passkey Functions');
assert.match(html, /getIdTokenResult\(user,true\)/,
  'Sensitive Admin actions must require a refreshed Firebase ID token with TOTP second-factor claim');
assert.match(html, /secondFactor!==\"totp\"/,
  'Admin UI must block sensitive actions until TOTP MFA is completed');
assert.match(html, /DISABLED · FREE PLAN/,
  'Passkey deployment must remain disabled on the free-first setup');

assert.ok(html.includes('data-main-tab="dashboard"') && html.includes('data-main-tab="users"') &&
  html.includes('data-main-tab="cloud"') && html.includes('data-main-tab="sally"') &&
  html.includes('data-main-tab="releases"') && html.includes('data-main-tab="security"') &&
  html.includes('data-main-tab="settings"'),
  'Admin dashboard must expose separate top-level navigation tabs');
assert.ok(html.includes('data-main-page="settings"') && html.includes('id="adminTheme"') &&
  html.includes('id="adminDensity"'),
  'Settings page must include functioning theme and density controls');
assert.ok(html.includes('src="./app-icon.webp"') && html.includes('src="./dashboard-header.webp"'),
  'Approved App Icon and Dashboard Header preview images must be referenced');
