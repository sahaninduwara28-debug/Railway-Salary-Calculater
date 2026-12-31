'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const worker = fs.readFileSync(path.join(root, 'cloudflare/salarypro-admin-api/src/index.js'), 'utf8');
const admin = fs.readFileSync(path.join(root, 'admin/index.html'), 'utf8');
const workerConfig = JSON.parse(fs.readFileSync(path.join(root, 'cloudflare/salarypro-admin-api/wrangler.jsonc'), 'utf8'));

assert.equal(workerConfig.name, 'salarypro-admin-api');
assert.equal(workerConfig.main, 'src/index.js');
assert.equal(workerConfig.vars.FIREBASE_PROJECT_ID, 'railway-salary-calculato-1fd86');

assert.match(worker, /async function authenticateAdmin/);
assert.match(worker, /if \(uid !== ADMIN_UID\) throw new Error\("forbidden"\)/);
assert.match(worker, /hasVerifiedCloudConsent\(record, uid\)/);
assert.match(worker, /async function listConsentUsers/);
assert.match(worker, /const summaryState = state \? \{/);
assert.match(worker, /entries: state\.entries \?\?/);
assert.match(worker, /backupAvailable: !!record\.encryptedBackup \|\| !!record\.state/);
assert.match(worker, /async function readUser\(/);
assert.match(worker, /async function readUserSummary\(/);

assert.match(worker, /\/admin\/users/);
assert.match(worker, /\/admin\/user"/);
assert.match(worker, /\/admin\/user-summary/);
assert.match(worker, /\/admin\/ai-analytics/);
assert.match(worker, /\/admin\/salary-status/);
assert.match(worker, /updateMask\.fieldPaths/);
assert.match(worker, /timestampValue: new Date\(\)\.toISOString\(\)/);
assert.match(worker, /adminVaultAudit/);

assert.match(worker, /https:\/\/www\.googleapis\.com\/auth\/firebase\.messaging/);
assert.match(worker, /secretName = "FIREBASE_SERVICE_ACCOUNT_JSON"/, 'Firestore must keep using the existing Admin Worker service account by default.');
assert.match(worker, /serviceAccessToken\(env, scopes, "FIREBASE_FCM_SERVICE_ACCOUNT_JSON"\)/, 'FCM must use its separate dedicated service-account secret.');
assert.match(worker, /fcm_service_account_secret_missing/, 'A missing dedicated FCM secret must return a clear diagnostic instead of silently using the Firestore account.');
assert.match(worker, /salary-pro-salary-status/);
assert.ok(worker.includes("Railway Salary Update | දුම්රිය වැටුප් යාවත්කාලීන කිරීම"), "The FCM notification title must be bilingual.");
assert.ok(worker.includes("Payment instructions sent to the bank (reported). | ගෙවීම් උපදෙස් බැංකුවට යොමු කළ බව වාර්තා වේ."), "The sent-to-bank status body must include English and Sinhala.");
assert.ok(worker.includes("SALARY_MONTHS_SI"), "The FCM body must include the month in Sinhala and English.");
assert.ok(worker.includes("englishMonth + \" \" + yearLabel + \" / \" + yearLabel + \" \" + sinhalaMonth"), "The month label must show both languages.");
assert.match(worker, /async function validateSalaryStatusFcm/);
assert.match(worker, /validate_only: true/);
assert.match(worker, /\/admin\/fcm-diagnostics/);
assert.match(worker, /notificationSent: false/);
assert.match(admin, /adminApi\("\/admin\/fcm-diagnostics"/);
assert.match(admin, /FCM credentials and send permission are valid/);
assert.match(admin, /No mobile notification was sent/);
assert.match(worker, /salary_pro_salary_status_v1/);
assert.match(worker, /https:\/\/fcm\.googleapis\.com\/v1\/projects/);
assert.match(worker, /fcm_permission_denied/);
assert.match(worker, /notificationSent: notification\.sent/);
const fcmStart = worker.indexOf('async function sendSalaryStatusFcm');
const fcmEnd = worker.indexOf('async function readSallyAiAnalytics', fcmStart);
assert.ok(fcmStart >= 0 && fcmEnd > fcmStart, 'FCM sender must be present.');
const fcmSource = worker.slice(fcmStart, fcmEnd);
assert.doesNotMatch(fcmSource, /\bnote\b|employeeId|accountNumber|salaryAmount/i, 'Push messages must not include internal notes or personal/bank data.');

assert.match(admin, /https:\/\/salarypro-admin-api\.sahaninduwara28\.workers\.dev/);
assert.match(admin, /current\.getIdToken\(\)/);
assert.match(admin, /adminApi\("\/admin\/users"/);
assert.match(admin, /adminApi\("\/admin\/user"/);
assert.match(admin, /adminApi\("\/admin\/ai-analytics/);
assert.match(admin, /adminApi\("\/admin\/salary-status/);
assert.doesNotMatch(admin, /httpsCallable|getFunctions|getFirestore|firebase-functions|firebase-firestore/);
assert.match(admin, /user\.uid!==ADMIN_UID/);
assert.match(admin, /salaryLiveAdminManager/);

console.log('PASS existing Cloudflare Worker retains Admin UID and consent security.');
console.log('PASS Admin PWA uses Firebase ID tokens with the existing Worker for users, analytics and salary status.');
console.log('PASS payroll publishing stores an audited Firestore status and requests a generic FCM topic notification.');
console.log('PASS FCM payload excludes internal notes and employee/bank personal data.');
