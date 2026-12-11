'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'admin', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'admin', 'sw.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'admin', 'manifest.webmanifest'), 'utf8'));

const version = html.match(/<meta name="application-version" content="([^"]+)"/)?.[1];
assert.equal(version, '3.6.0-admin.10', 'Admin PWA must identify the V3.6.0-aligned UI build.');
assert.match(html, /<meta name="theme-color" content="#071321">/);
assert.equal(manifest.display, 'standalone', 'Admin must remain installable as a PWA.');
assert.equal(manifest.theme_color, '#071321', 'Manifest theme must match the new glass UI.');
assert.equal(manifest.background_color, '#071321');

const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
const duplicateIds = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
assert.deepEqual(duplicateIds, [], 'Admin PWA must not contain duplicate HTML IDs.');

const moduleSource = html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1];
assert.ok(moduleSource, 'Firebase module script must remain present.');
const syntaxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-pro-admin-check-'));
const syntaxFile = path.join(syntaxDir, 'admin-module.mjs');
try {
  fs.writeFileSync(syntaxFile, moduleSource, 'utf8');
  const syntax = spawnSync(process.execPath, ['--check', syntaxFile], { encoding: 'utf8' });
  assert.equal(syntax.status, 0, 'Admin module JavaScript syntax check failed: ' + (syntax.stderr || syntax.stdout));
} finally {
  fs.rmSync(syntaxDir, { recursive: true, force: true });
}

// The five persistent dock destinations must map to one existing view each.
const nav = [...html.matchAll(/data-admin-view="([^"]+)"/g)].map(match => match[1]);
assert.deepEqual(nav, ['home', 'users', 'analytics', 'releases', 'settings']);
for (const view of nav) {
  const id = 'admin' + view.charAt(0).toUpperCase() + view.slice(1) + 'View';
  assert.ok(ids.includes(id), 'Bottom navigation target is missing: ' + id);
}
assert.ok(html.includes('id="adminBottomNav"'));
assert.ok(html.includes('env(safe-area-inset-bottom)'));
assert.ok(html.includes('backdrop-filter:blur(26px)'));

// User detail tabs use a separate namespace from the Admin bottom navigation.
const userTabs = [...html.matchAll(/data-user-tab="([^"]+)"/g)].map(match => match[1]);
assert.deepEqual(userTabs, ['overview', 'profile', 'records', 'history', 'payslips', 'salary', 'consent', 'raw']);
assert.ok(moduleSource.includes('querySelectorAll("[data-user-tab]")'));
assert.ok(!moduleSource.includes('querySelectorAll("[data-tab]")'), 'Legacy generic tab selector must not collide with Admin navigation.');
assert.ok(html.includes('id="usersRefreshBtn"') && html.includes('id="backToUsersBtn"'));

// Each Settings tile must lead to an implemented settings page.
const settingsTabs = [...html.matchAll(/data-settings-tab="([^"]+)"/g)].map(match => match[1]);
assert.deepEqual(settingsTabs, ['appearance', 'access', 'privacy', 'security', 'diagnostics', 'about']);
for (const key of settingsTabs) {
  assert.ok(ids.includes('adminSettingsPage-' + key), 'Settings page is missing: ' + key);
}
assert.ok(moduleSource.includes('function openAdminSettingsPage(key)'));
assert.ok(moduleSource.includes('function closeAdminSettingsPage()'));
assert.ok(moduleSource.includes('function applyAdminTheme(theme)'));
assert.ok(moduleSource.includes('function applyAdminLanguage(language)'));
const bilingualElements = [...html.matchAll(/data-en="[^"]+" data-si="[^"]+"/g)].length;
assert.ok(bilingualElements >= 80, 'Admin PWA static navigation, dashboard, filters, release and settings labels must be bilingual.');
assert.ok(html.includes('data-placeholder-en="Name / Email / UID / Employee ID"'));
assert.ok(html.includes('data-placeholder-si="නම / ඊමේල් / UID / සේවක අංකය"'));
assert.ok(moduleSource.includes('data-placeholder-en][data-placeholder-si]'), 'Admin PWA language switch must also translate search placeholders.');

// Profile photo data must render as a validated image preview, not as a giant base64 text value.
assert.ok(moduleSource.includes('function safeImageSource(value)'));
assert.ok(moduleSource.includes('function profileImageHTML(profile)'));
assert.ok(moduleSource.includes('objectHTML(p,true)'));
assert.ok(moduleSource.includes('data:image\\/'));
assert.ok(moduleSource.includes('referrerPolicy') || moduleSource.includes('referrerpolicy'));


// All redesigned Admin PWA controls must be wired to working handlers.
for (const selector of ['[data-admin-view]', '[data-settings-tab]', '[data-settings-back]', '[data-user-tab]']) {
  assert.ok(moduleSource.includes('querySelectorAll("' + selector + '")'), 'Missing delegated control binding: ' + selector);
}
for (const handler of [
  'showAdminView(button.dataset.adminView)',
  'openAdminSettingsPage(button.dataset.settingsTab)',
  'closeAdminSettingsPage',
  'addEventListener("click",toggleAdminTheme)',
  'addEventListener("click",toggleAdminLanguage)',
  'addEventListener("click",loadUsers)',
  'addEventListener("click",refreshPwaDiagnostics)',
  'addEventListener("click",updateAdminPwa)',
  'addEventListener("click",exportUsersCsv)'
]) {
  assert.ok(moduleSource.includes(handler), 'Missing Admin dashboard interaction: ' + handler);
}
assert.ok(html.includes('id="adminDataStatus"'), 'Home dashboard must display cloud loading/errors.');
assert.ok(moduleSource.includes('status("adminDataStatus",message,"error")'), 'Cloud data errors must be visible on Home.');
assert.ok(moduleSource.includes('Consent තහවුරු කළ Cloud ගිණුම්'), 'Zero-user state must explain consent-gated visibility.');


// Admin PWA device-local PIN lock and inactivity lock.
assert.ok(html.includes('id="adminSettingsPage-security"'));
assert.ok(html.includes('id="adminLockScreen"'));
assert.ok(moduleSource.includes('const ADMIN_PIN_KEY="salaryProAdminPinV1"'));
assert.ok(moduleSource.includes('function isAdminLockEnabled()'));
assert.ok(moduleSource.includes('function scheduleAdminAutoLock()'));
assert.ok(moduleSource.includes('getAdminAutoLockMinutes()===0'), 'Immediately must lock when the PWA is backgrounded.');
assert.ok(moduleSource.includes('if(![0,0.25,0.5,1,2,5,10,15,30,60].includes(n))return;'), 'Immediately must be accepted and saved by the Auto Lock selector.');
assert.ok(html.includes('<option value="0" data-en="Immediately (when app is backgrounded)"'), 'Auto Lock must offer an Immediately option.');

assert.ok(moduleSource.includes('async function saveAdminPin(e)'));
assert.ok(moduleSource.includes('async function unlockAdminScreen(e)'));
assert.ok(moduleSource.includes('PBKDF2-SHA-256'));
assert.ok(moduleSource.includes('iterations=210000'));
assert.ok(moduleSource.includes('document.addEventListener("visibilitychange"'));
assert.ok(moduleSource.includes('if(isAdminLockEnabled()){showAdminLockScreen();return}'));
assert.ok(moduleSource.includes('ADMIN_PIN_KEY,ADMIN_LOCK_KEY,ADMIN_AUTO_LOCK_KEY'));
assert.ok(html.includes('Biometrics and screenshot blocking are not exposed by a normal browser PWA'));

// User-detail records must load from cloud backups, be retained across refresh, and be visible.
assert.ok(moduleSource.includes('s.entries??s.records??s.attendanceEntries??s.attendanceRecords??s.calendarEntries'));
assert.ok(moduleSource.includes('s.history??s.salaryHistory??s.salarySnapshots'));
assert.ok(moduleSource.includes('s.paysheets??s.payslips??s.salarySlips'));
assert.ok(moduleSource.includes('async function loadSelectedUserData(uid)'));
assert.ok(moduleSource.includes('selectedUser._decryptedState=result.state||{}'));
assert.ok(moduleSource.includes('refreshed._decryptedState=previous._decryptedState'));
assert.ok(html.includes('id="detailDataStatus"'));
assert.ok(html.includes('id="retryUserBackupBtn"'));
assert.ok(moduleSource.includes('async function retrySelectedUserData()'));
assert.ok(moduleSource.includes('Recent Attendance / OT Records'));


// Cloudflare Worker provides the free-tier server-mediated Firestore read path.
assert.ok(moduleSource.includes('const WORKER_API_BASE="https://salarypro-admin-api.sahaninduwara28.workers.dev"'));
assert.ok(moduleSource.includes('async function workerRequest(path,options={})'));
assert.ok(moduleSource.includes('user.getIdToken()'));
assert.ok(moduleSource.includes('workerRequest("/admin/users"+query)'));
assert.ok(moduleSource.includes('Array.isArray(result.users)'));
assert.ok(moduleSource.includes('nextCursor=result.nextCursor||null'));
assert.ok(moduleSource.includes('workerRequest("/admin/user"'));
assert.ok(moduleSource.includes('workerRequest("/admin/user-summary"'));
assert.ok(moduleSource.includes("async function hydrateUserSummaries(items)"));
assert.ok(moduleSource.includes('workerRequest("/admin/user-summary"'));
assert.ok(moduleSource.includes("attendanceCount"));
assert.ok(moduleSource.includes("salaryHistoryCount"));
assert.ok(moduleSource.includes("function summaryStatsOf(u)"));
assert.ok(moduleSource.includes("summaryResult.failed"));
assert.ok(moduleSource.includes("if(previous._summaryStats)refreshed._summaryStats=previous._summaryStats;"));
assert.ok(moduleSource.includes("selectedUser._summaryStats=localSummaryStats(selectedUser);"));
assert.ok(moduleSource.includes('val(u,["displayName"])'));
assert.ok(moduleSource.includes('val(u,["employeeId"])'));
assert.ok(moduleSource.includes('selectedUser._decryptedState=result.state||{}'));
assert.ok(moduleSource.includes('if(target.backupAvailable===false&&!target.encryptedBackup)'));
assert.ok(!moduleSource.includes('httpsCallable'), 'Admin user records must not depend on Cloud Functions deployment.');
assert.ok(html.includes('id="loadMoreUsers"'));
assert.ok(moduleSource.includes('$("loadMoreUsers").addEventListener("click",()=>loadUsers(false))'));

// Authentication and consent-gated read-only data access are preserved.
assert.ok(moduleSource.includes('const ADMIN_UID='));
assert.ok(moduleSource.includes('if(user.uid!==ADMIN_UID)'));
assert.ok(moduleSource.includes('signInWithEmailAndPassword'));
assert.ok(moduleSource.includes('signInWithEmailAndPassword'));
assert.ok(moduleSource.includes('signInWithPopup'));
assert.ok(moduleSource.includes('signInWithRedirect'));
assert.ok(moduleSource.includes('getRedirectResult'));
assert.ok(moduleSource.includes('authDomain:"salarypro-admin-1fd86.web.app"'));
assert.ok(moduleSource.includes('function isMobileAdminLogin()'));
for (const writeMethod of ['setDoc(', 'updateDoc(', 'addDoc(', 'deleteDoc(']) {
  assert.ok(!moduleSource.includes(writeMethod), 'Admin PWA must remain read-only; found ' + writeMethod);
}

// The shell cache is versioned and the Service Worker does not cache cross-origin Firebase requests.
assert.ok(sw.includes("const CACHE_NAME = 'salary-pro-admin-shell-v11'"));
assert.ok(sw.includes("url.origin !== self.location.origin"));
assert.ok(sw.includes("url.pathname.startsWith('/__/auth/')"), 'Firebase OAuth callback requests must bypass the shell cache.');
assert.ok(sw.includes("url.pathname.startsWith('/__/firebase/')"), 'Firebase helper requests must bypass the shell cache.');
assert.ok(sw.includes("request.mode === 'navigate'"));
assert.ok(sw.includes("key.startsWith('salary-pro-admin-shell-')"));
assert.ok(html.includes('salary-pro-admin-shell-v11'));
assert.ok(manifest.icons.some(icon => icon.src === './icon-192.png' && icon.sizes === '192x192' && icon.type === 'image/png'));
assert.ok(html.includes('<link rel="apple-touch-icon" href="./icon-192.png">'));
assert.ok(html.includes('src="./icon-192.png"'));
assert.ok(sw.includes("'./icon-192.png'"));
assert.ok(html.includes('alt="S14 train"'));
assert.ok((html.match(/alt="S14 train"/g)||[]).length===2, 'S14 train photo must replace both SP badges.');
assert.ok(!html.includes('v3.5.1'), 'Old release-process version text must be removed.');

console.log('PASS Admin PWA V3.6.0 UI metadata and installable manifest');
console.log('PASS unique IDs and valid module JavaScript');
console.log('PASS five-tab navigation, user detail tabs and safe-area layout');
console.log('PASS Admin Settings categories and functional theme/language controls');
console.log('PASS profile photo preview instead of raw Base64 text');
console.log('PASS admin-only authentication, consent-gated read-only access');
console.log('PASS versioned PWA cache and no cross-origin Firebase caching');
