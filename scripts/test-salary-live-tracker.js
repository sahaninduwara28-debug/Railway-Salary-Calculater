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
const cloudFunctions = fs.readFileSync(path.join(root, 'functions/index.js'), 'utf8');
const schedule = JSON.parse(fs.readFileSync(path.join(root, 'www/data/treasury-salary-dates-2027.json'), 'utf8'));
const schedule2026 = JSON.parse(fs.readFileSync(path.join(root, 'www/data/treasury-salary-dates-2026.json'), 'utf8'));
const serviceWorker = fs.readFileSync(path.join(root, 'www/sw.js'), 'utf8');
const lazyLoader = fs.readFileSync(path.join(root, 'www/salary-pro-lazy-loader.js'), 'utf8');
const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
const nativePatch = fs.readFileSync(path.join(root, 'scripts/patch-android-bank-notifications.py'), 'utf8');
const adminServiceWorker = fs.readFileSync(path.join(root, 'admin/sw.js'), 'utf8');
const adminDeployWorkflow = fs.readFileSync(path.join(root, '.github/workflows/deploy-admin-pwa.yml'), 'utf8');
const salaryLiveDeployWorkflow = fs.readFileSync(path.join(root, '.github/workflows/deploy-salary-live-firebase.yml'), 'utf8');

execFileSync(process.execPath, ['--check', path.join(root, 'www/salary-live-tracker.js')], { stdio: 'pipe' });
execFileSync(process.execPath, ['--check', path.join(root, 'functions/index.js')], { stdio: 'pipe' });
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
assert.ok(adminServiceWorker.includes('salary-pro-admin-shell-v3-preserved-admin-and-mobile-salary-push'), 'Admin PWA cache must be refreshed.');
assert.ok(adminDeployWorkflow.includes("github.ref == 'refs/heads/feature/salary-live-tracker-build-1172'"), 'Admin PWA deployment must be manually available from the Salary Live branch.');
assert.ok(salaryLiveDeployWorkflow.includes("workflow_dispatch:"), 'Salary Live Firebase deployment must require a manual dispatch.');
assert.ok(salaryLiveDeployWorkflow.includes("github.ref == 'refs/heads/feature/salary-live-tracker-build-1172'"), 'Salary Live Firebase deployment must be restricted to the verified feature branch.');
assert.ok(salaryLiveDeployWorkflow.includes("npm run test:firestore-emulator"), 'Firestore rules must pass emulator tests before deployment.');
assert.ok(salaryLiveDeployWorkflow.includes("functions:adminListConsentedUsers"), 'Deployment must include the consent-limited user list callable.');
assert.ok(salaryLiveDeployWorkflow.includes("functions:adminReadUserData"), 'Deployment must include the audited encrypted user-data reader.');
assert.ok(salaryLiveDeployWorkflow.includes("functions:adminReadSallyAiAnalytics"), 'Deployment must include privacy-safe AI analytics callable.');
assert.ok(salaryLiveDeployWorkflow.includes("functions:adminPublishSalaryStatus"), 'Deployment must include the Admin payroll notification callable.');
assert.ok(salaryLiveDeployWorkflow.includes("firebase deploy --only functions:adminListConsentedUsers,functions:adminReadUserData,functions:adminReadSallyAiAnalytics,functions:adminPublishSalaryStatus,firestore:rules,hosting:admin"), 'Deployment must be restricted to the four named functions, Firestore Rules and Admin Hosting.');
assert.ok(!salaryLiveDeployWorkflow.includes("--only firestore,functions"), 'Deployment must not publish all Firebase resources.');
assert.ok(salaryLiveDeployWorkflow.includes("FIREBASE_SERVICE_ACCOUNT"), 'Deployment must use the protected Firebase service account secret.');
assert.ok(tracker.includes("The Salary Live Firestore rules must be deployed"), 'Permission-denied errors should identify the missing rules deployment.');


assert.ok(html.includes('id="salaryLive"'), 'Salary Live page must exist.');
assert.ok(html.includes("onclick=\"tab('salaryLive')\""), 'Salary Live page must be reachable from More.');
assert.ok(!html.includes('src="./salary-live-tracker.js"') && lazyLoader.includes("salaryLiveTracker:'./salary-live-tracker.js'") && lazyLoader.includes("if(id==='salaryLive')return load('salaryLive')"), 'Salary Live module must be available through first-use lazy loading.');
assert.ok(!html.includes('salaryLiveAdminPanel'), 'Employee app must not contain the Admin payroll publishing panel.');
assert.ok(!html.includes('salaryLivePublishAdmin'), 'Employee app must not expose an Admin publish control.');
assert.ok(!tracker.includes('publishAdminStatus'), 'Employee app must not contain payroll publishing logic.');
assert.ok(!tracker.includes('ADMIN_UID'), 'Employee tracker must not decide Admin privileges locally.');
assert.ok(tracker.includes('salaryLiveAdminStatus'), 'Employee app must still read the published Admin status.');
assert.ok(adminHtml.includes('id="salaryLiveAdminManager"'), 'Private Admin Dashboard must contain the Salary Live status manager.');
assert.ok(adminHtml.includes('id="publishSalaryAdminStatus"'), 'Admin Dashboard must expose the payroll publish action.');
assert.ok(adminHtml.includes('async function publishSalaryAdminStatus()'), 'Admin Dashboard must implement the status publishing action.');
assert.ok(adminHtml.includes('user.uid!==ADMIN_UID'), 'Admin Dashboard must verify the exact authorised Firebase UID.');
assert.ok(adminHtml.includes('httpsCallable(functions,"adminReadSallyAiAnalytics")'), 'Admin Dashboard must read Sally AI aggregates through its callable.');
assert.ok(!adminHtml.includes('collectionGroup(db,"daily")'), 'Admin Dashboard must not bypass Firestore rules for Sally AI analytics.');
assert.ok(!adminHtml.includes('setDoc(doc(db,"salaryLiveAdminStatus",month)'), 'Admin Dashboard must not write payroll status directly from the client.');
assert.ok(adminHtml.includes('onSnapshot(doc(db,"salaryLiveAdminStatus",month)'), 'Admin Dashboard must display live published status.');
assert.ok(adminHtml.includes('httpsCallable(functions,"adminPublishSalaryStatus")'), 'Admin must publish through the protected Cloud Function rather than client-side Firestore writes.');
assert.ok(adminHtml.includes('Firebase accepted the mobile notification request'), 'Admin must distinguish FCM acceptance from confirmed device delivery.');
assert.ok(cloudFunctions.includes('exports.adminListConsentedUsers = onCall'), 'Admin user list callable must be available for deployment.');
assert.ok(cloudFunctions.includes('exports.adminReadUserData = onCall'), 'Consent-gated encrypted user-data reader must remain available.');
assert.ok(cloudFunctions.includes('exports.adminPublishSalaryStatus = onCall'), 'Admin payroll publisher callable must exist.');
assert.ok(cloudFunctions.includes('exports.adminReadSallyAiAnalytics = onCall'), 'Sally AI aggregate analytics callable must exist.');
assert.ok(cloudFunctions.includes("const SALARY_STATUS_FCM_TOPIC = 'salary-pro-salary-status'"), 'Server FCM topic must match the Android app.');
assert.ok(cloudFunctions.includes("type: 'salary_status'"), 'Salary status push must use its typed data payload.');
assert.ok(cloudFunctions.includes("channelId: 'salary_pro_salary_status_v1'"), 'Server FCM channel must match the Android app channel.');
assert.ok(cloudFunctions.includes("body: monthLabel + ': ' + SALARY_STATUS_PUSH_TEXT[status]"), 'Mobile push body must contain only the generic month/status message.');
assert.ok(!cloudFunctions.slice(cloudFunctions.indexOf('const messageId = await admin.messaging().send({'), cloudFunctions.indexOf('return {\n      statusPublished: true,\n      notificationSent: true')).includes('note'), 'Internal admin notes must not be included in the mobile FCM payload.');
assert.ok(appSource.includes("const SALARY_PRO_SALARY_STATUS_TOPIC='salary-pro-salary-status'"), 'Android app must subscribe to the server salary-status topic.');
assert.ok(appSource.includes("await messaging.subscribeToTopic({topic:SALARY_PRO_SALARY_STATUS_TOPIC})"), 'Android app must subscribe after notification permission is granted.');
assert.ok(appSource.includes("data.type==='salary_status'"), 'Foreground salary-status push must generate a local notification.');
assert.ok(appSource.includes("const SALARY_PRO_SALARY_STATUS_CHANNEL_ID='salary_pro_salary_status_v1'"), 'Android app must register the salary status channel.');
assert.ok(serviceWorker.includes('salary-pro-v3-6-shell-71-build-1529-phase2f-lazy-startup'), 'App shell cache must be advanced for Build #1317 assets.');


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

// Employee-only salary confirmation safeguards.
assert.match(tracker, /function monthKeyFromTimestamp\(timestamp\)/,
  'A bank candidate must derive its salary month from the notification timestamp.');
assert.match(tracker, /const candidateMonth=monthKeyFromTimestamp\(candidate\.postedAt\)/,
  'Candidate confirmation must use the notification month.');
assert.match(tracker, /saveLocalStatus\('received',candidateMonth\)/,
  'Candidate confirmation must save the derived month locally.');
assert.match(tracker, /reportCommunity\('bank_notification',candidate\.bankCode,candidateMonth\)/,
  'Community reporting must use the same candidate month.');
assert.match(tracker, /function saveLocalStatus\(status, monthKey=selectedMonth\(\)\)/);
assert.match(tracker, /if\(shareCommunity&&!bank\)/,
  'Bank selection is required only for community sharing.');
assert.match(tracker, /alreadyExists:true,monthKey,bankCode/,
  'Duplicate community reports must be idempotent.');
assert.match(tracker, /saved on this device, but community sharing failed/,
  'Local save success must not be hidden by Cloud share failure.');
assert.match(tracker, /Salary month:/,
  'Candidate cards must show their derived salary month.');
assert.match(tracker, /Community sharing is off/,
  'Opt-out feedback must confirm local-only tracking remains usable.');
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
assert.ok(serviceWorker.includes('salary-pro-v3-6-shell-71-build-1529-phase2f-lazy-startup'), 'App shell cache version must be advanced for Build #1317.');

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
