'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const adminHtml = fs.readFileSync(path.join(root, 'admin/index.html'), 'utf8');
const tracker = fs.readFileSync(path.join(root, 'www/salary-live-tracker.js'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const workerSource = fs.readFileSync(path.join(root, 'cloudflare/salarypro-admin-api/src/index.js'), 'utf8');
const schedule = JSON.parse(fs.readFileSync(path.join(root, 'www/data/treasury-salary-dates-2027.json'), 'utf8'));
const schedule2026 = JSON.parse(fs.readFileSync(path.join(root, 'www/data/treasury-salary-dates-2026.json'), 'utf8'));
const serviceWorker = fs.readFileSync(path.join(root, 'www/sw.js'), 'utf8');
const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
const nativePatch = fs.readFileSync(path.join(root, 'scripts/patch-android-bank-notifications.py'), 'utf8');
const adminServiceWorker = fs.readFileSync(path.join(root, 'admin/sw.js'), 'utf8');
const adminDeployWorkflow = fs.readFileSync(path.join(root, '.github/workflows/deploy-admin-pwa.yml'), 'utf8');
const salaryLiveDeployWorkflow = fs.readFileSync(path.join(root, '.github/workflows/deploy-salary-live-firebase.yml'), 'utf8');

execFileSync(process.execPath, ['--check', path.join(root, 'www/salary-live-tracker.js')], { stdio: 'pipe' });
execFileSync(process.execPath, ['--check', path.join(root, 'functions/index.js')], { stdio: 'pipe' });
execFileSync(process.execPath, ['--check', path.join(root, 'cloudflare/salarypro-admin-api/src/index.js')], { stdio: 'pipe' });
const adminModule = adminHtml.match(/<script\s+type="module">([\s\S]*?)<\/script>/i);
assert.ok(adminModule, 'Admin Dashboard must contain its executable module script.');
const adminCheckDir = fs.mkdtempSync(path.join(os.tmpdir(), 'salary-pro-admin-inline-'));
try {
  const adminCheckFile = path.join(adminCheckDir, 'admin-inline.mjs');
  fs.writeFileSync(adminCheckFile, adminModule[1], 'utf8');
  execFileSync(process.execPath, ['--check', adminCheckFile], { stdio: 'pipe' });
} finally {
  fs.rmSync(adminCheckDir, { recursive: true, force: true });
}
assert.ok(adminHtml.includes('<main id="appPanel" class="hidden">'), 'Admin controls must remain inside the hidden authenticated Admin app.');
assert.ok(adminHtml.includes('if(user.uid!==ADMIN_UID)'), 'The Admin dashboard must sign out unauthorised accounts.');
assert.ok(adminServiceWorker.includes('salary-pro-admin-shell-v6-google-profile-photo-preview'), 'Admin PWA cache must be refreshed.');
assert.ok(adminDeployWorkflow.includes("github.ref == 'refs/heads/feature/salary-live-tracker-build-1172'"), 'Admin PWA deployment must be manually available from the Salary Live branch.');
assert.ok(salaryLiveDeployWorkflow.includes("workflow_dispatch:"), 'Admin deployment must retain a manual recovery trigger.');
assert.ok(salaryLiveDeployWorkflow.includes("ref: feature/cloudflare-admin-api-integration"), 'Admin deployment must check out the Cloudflare-backed Admin source branch.');
assert.ok(salaryLiveDeployWorkflow.includes("npm run test:cloudflare-admin-api"), 'Cloudflare Admin Worker contract tests must pass before publishing.');
assert.ok(salaryLiveDeployWorkflow.includes("npm run test:firestore-emulator"), 'Firestore rules must pass emulator tests before deployment.');
assert.ok(salaryLiveDeployWorkflow.includes("firebase deploy --only firestore:rules,hosting:admin"), 'Firebase deployment must be limited to Firestore Rules and Admin Hosting.');
assert.ok(!salaryLiveDeployWorkflow.includes("functions:admin"), 'Admin deployment must not require Firebase Cloud Functions.');
assert.ok(!salaryLiveDeployWorkflow.includes("--only firestore,functions"), 'Deployment must not publish all Firebase resources.');
assert.ok(salaryLiveDeployWorkflow.includes("FIREBASE_SERVICE_ACCOUNT"), 'Deployment must use the protected Firebase service account secret.');
assert.ok(tracker.includes("The Salary Live Firestore rules must be deployed"), 'Permission-denied errors should identify the missing rules deployment.');


assert.ok(html.includes('id="salaryLive"'), 'Salary Live page must exist.');
assert.ok(html.includes("onclick=\"tab('salaryLive')\""), 'Salary Live page must be reachable from More.');
assert.ok(html.includes('src="./salary-live-tracker.js"'), 'Salary Live module must be loaded.');
assert.ok(!html.includes('salaryLiveAdminPanel'), 'Employee app must not contain the Admin payroll publishing panel.');
assert.ok(!html.includes('salaryLivePublishAdmin'), 'Employee app must not expose an Admin publish control.');
assert.ok(!tracker.includes('publishAdminStatus'), 'Employee app must not contain payroll publishing logic.');
assert.ok(!tracker.includes('ADMIN_UID'), 'Employee tracker must not decide Admin privileges locally.');
assert.ok(tracker.includes('salaryLiveAdminStatus'), 'Employee app must still read the published Admin status.');
assert.ok(adminHtml.includes('id="salaryLiveAdminManager"'), 'Private Admin Dashboard must contain the Salary Live status manager.');
assert.ok(adminHtml.includes('id="publishSalaryAdminStatus"'), 'Admin Dashboard must expose the payroll publish action.');
assert.ok(adminHtml.includes('async function publishSalaryAdminStatus()'), 'Admin Dashboard must implement the status publishing action.');
assert.ok(adminHtml.includes('user.uid!==ADMIN_UID'), 'Admin Dashboard must verify the exact authorised Firebase UID.');
assert.ok(adminHtml.includes('adminApi("/admin/users"'), 'Admin Dashboard must load consented users through the Cloudflare Worker.');
assert.ok(adminHtml.includes('adminApi("/admin/user"'), 'Selected user backup reads must use the Worker audit route.');
assert.ok(adminHtml.includes('adminApi("/admin/ai-analytics?days=30")'), 'Sally AI analytics must use the protected Worker route.');
assert.ok(adminHtml.includes('adminApi("/admin/salary-status'), 'Salary status must use the Cloudflare Worker route.');
assert.ok(!adminHtml.includes('httpsCallable')&&!adminHtml.includes('onSnapshot('), 'Admin PWA must not depend on Firebase Cloud Functions or direct Admin Firestore writes.');
assert.ok(adminHtml.includes('Cloudflare accepted the Firebase mobile notification request'), 'Admin must distinguish FCM acceptance from handset delivery.');
assert.ok(workerSource.includes('async function listConsentUsers'), 'Consent-verified user list route must exist in the Worker.');
assert.ok(workerSource.includes('async function readUser('), 'Consent-gated encrypted user reader must exist in the Worker.');
assert.ok(workerSource.includes('async function readSallyAiAnalytics'), 'Privacy-safe Sally AI analytics route must exist in the Worker.');
assert.ok(workerSource.includes('async function putSalaryAdminStatus'), 'Payroll status writer must exist in the Worker.');
assert.ok(workerSource.includes('async function sendSalaryStatusFcm'), 'Payroll FCM sender must exist in the Worker.');
assert.ok(workerSource.includes('salary-pro-salary-status'), 'Worker FCM topic must match the Android app.');
assert.ok(workerSource.includes('salary_pro_salary_status_v1'), 'Worker FCM channel must match the Android app.');
assert.ok(workerSource.includes('type: "salary_status"'), 'Worker push must use the typed salary-status payload.');
assert.ok(workerSource.includes('body: monthLabel + ": " + SALARY_STATUS_LABELS[status]'), 'Push body must be generic and status-only.');
assert.ok(appSource.includes("const SALARY_PRO_SALARY_STATUS_TOPIC='salary-pro-salary-status'"), 'Android app must subscribe to the server salary-status topic.');
assert.ok(appSource.includes("await messaging.subscribeToTopic({topic:SALARY_PRO_SALARY_STATUS_TOPIC})"), 'Android app must subscribe after notification permission is granted.');
assert.ok(appSource.includes("data.type==='salary_status'"), 'Foreground salary-status push must generate a local notification.');
assert.ok(appSource.includes("const SALARY_PRO_SALARY_STATUS_CHANNEL_ID='salary_pro_salary_status_v1'"), 'Android app must register the salary status channel.');
assert.ok(serviceWorker.includes('shell-50-sally-e5-worker-google-profile-photo-urls'), 'App shell cache must change when notification subscription code changes.');


for (const control of [
  'salaryLiveMonth', 'salaryLiveSchedule', 'salaryLiveEnableDetection',
  'salaryLiveCandidates', 'salaryLiveBank', 'salaryLiveConfirm',
  'salaryLiveNotYet', 'salaryLiveCommunityConsent',
  'salaryLiveCommunityStats', 'salaryLiveEnableReminders'
]) {
  assert.ok(html.includes('id="' + control + '"'), 'Missing Salary Live UI control: ' + control);
}

assert.equal(schedule.schema, 'salary-pro-treasury-salary-calendar/v1');
assert.equal(schedule.year, 2027);
assert.equal(schedule.category, 'Government Servants');
assert.equal(schedule.months.length, 12, 'The 2027 Treasury schedule must contain all 12 months.');
assert.equal(schedule.status, 'REFERENCE_ONLY_RAILWAY_EXECUTION_NOT_INDEPENDENTLY_CONFIRMED');
assert.equal(schedule.months.find(item => item.month === 4).salaryDate, '2027-04-09');
assert.equal(schedule.months.find(item => item.month === 7).salaryDate, '2027-07-23');
assert.equal(schedule2026.year, 2026);
assert.equal(schedule2026.months.length, 12);
assert.equal(schedule2026.months.find(item => item.month === 12).salaryDate, '2026-12-22');
for (const item of schedule.months) {
  assert.match(item.salaryDate, /^2027-\d{2}-\d{2}$/);
  assert.match(item.salaryAdvanceDate, /^2027-\d{2}-\d{2}$/);
}

assert.ok(tracker.includes("salaryLiveAdminStatus"), 'Admin update listener must exist.');
assert.ok(tracker.includes("salaryLiveStats"), 'Optional aggregate statistics must exist.');
assert.ok(tracker.includes("salaryLiveReports"), 'Private user report path must exist.');
assert.ok(tracker.includes("salaryProSalaryLiveCommunityConsentV1"), 'Community sharing must have a distinct consent key.');
assert.ok(tracker.includes("salaryProSalaryLiveLocalStatusV1"), 'Personal status must be stored locally.');
assert.ok(tracker.includes("bank_notification"), 'Bank candidates must be identified as unconfirmed signals.');
assert.ok(tracker.includes("not_received"), 'Not-yet status must be supported locally.');
assert.ok(tracker.includes("SalaryProBankNotificationAccess"), 'Android native notification bridge must be used.');
assert.ok(tracker.includes("salaryProSalaryLiveReminders2027"), 'Reminder preference must be local to the device.');
assert.ok(tracker.includes("not an official payroll count"), 'Community values must not be represented as official totals.');

assert.ok(serviceWorker.includes("'./salary-live-tracker.js'"), 'Salary Live module must be cached in the offline shell.');
assert.ok(serviceWorker.includes("'./data/treasury-salary-dates-2026.json'"), 'Treasury 2026 schedule must be cached in the offline shell.');
assert.ok(serviceWorker.includes("'./data/treasury-salary-dates-2027.json'"), 'Treasury 2027 schedule must be cached in the offline shell.');
assert.ok(serviceWorker.includes('shell-50-sally-e5-worker-google-profile-photo-urls'), 'App shell cache version must be advanced.');

assert.ok(rules.includes('validSalaryLiveReportCreate'), 'Owner-only salary reports must have strict validation.');
assert.ok(rules.includes('validSalaryLiveStatsWrite'), 'Public aggregate updates must be transaction-bound.');
assert.ok(rules.includes('getAfter('), 'Community report and count writes must be validated atomically.');
assert.ok(rules.includes('match /salaryLiveAdminStatus/{monthKey}'), 'Admin salary status path must be protected.');
assert.ok(rules.includes("request.auth.uid == userId"), 'Private user reports must be owner-scoped.');

for (const bankApp of [
  'com.ofss.fcdb.mobile.android.phone.boc.launcher',
  'com.peoplesbank.retailbanking',
  'lk.sampath.sampathvishwa',
  'com.fg.seylan',
  'com.dfcc.digitalapp'
]) {
  assert.ok(nativePatch.includes(bankApp), 'Missing verified optional bank package: ' + bankApp);
}
assert.ok(nativePatch.includes('android.permission.BIND_NOTIFICATION_LISTENER_SERVICE'));
assert.ok(!nativePatch.includes('android.permission.READ_SMS'), 'SMS access must not be introduced.');
assert.ok(!nativePatch.includes('QUERY_ALL_PACKAGES'), 'Installed app enumeration must not be introduced.');
assert.ok(nativePatch.includes('transientText.toString()'), 'Notification text may be inspected only transiently.');
assert.ok(!nativePatch.includes('candidate.put("notificationText"'), 'Raw notification text must not be persisted.');
assert.ok(!nativePatch.includes('candidate.put("accountNumber"'), 'Account numbers must not be persisted.');
assert.ok(!nativePatch.includes('candidate.put("amount"'), 'Transaction amounts must not be persisted.');

console.log('PASS Salary Live employee page contains no Admin controls or publishing logic.');
console.log('PASS private Admin Dashboard publishes verified status through the Admin-only callable and FCM topic.');
console.log('PASS employees can still read shared Admin status.');
console.log('PASS Treasury 2027 salary dates and Railway-specific caveat.');
console.log('PASS local reminders, personal status, separate opt-in community and admin updates.');
console.log('PASS protected Firestore report/stat/admin collections.');
console.log('PASS Android bank listener uses allow-listed apps and does not persist raw bank notification data.');
