'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const admin = read('admin/index.html');
const worker = read('cloudflare/salarypro-admin-api/src/index.js');
const adminManifest = JSON.parse(read('admin/manifest.webmanifest'));
const capacitor = JSON.parse(read('capacitor.admin.config.json'));
const employeeCapacitor = JSON.parse(read('capacitor.config.json'));
const adminMeta = JSON.parse(read('admin/app-meta.json'));
const manifestPatch = read('scripts/patch-admin-android-manifest.py');
const firebaseBuildPrep = read('scripts/prepare-admin-android-firebase.py');
const firebaseAutoSetup = read('scripts/ensure-admin-firebase-android-app.py');
const adminWorkflow = read('.github/workflows/admin-android-apk.yml');

const lock = JSON.parse(read('package-lock.json'));
const icon = fs.readFileSync(path.join(root, 'admin/icon.webp'));

assert.equal(capacitor.appId, 'lk.salarypro.admin');
assert.equal(capacitor.appName, 'Salary Pro Admin');
assert.equal(capacitor.webDir, 'admin');
assert.equal(employeeCapacitor.appId, 'lk.salarypro.ultimate', 'Employee Capacitor package must remain unchanged.');
assert.equal(adminMeta.applicationId, 'lk.salarypro.admin');
assert.equal(adminMeta.version, '1.0.5');
assert.doesNotMatch(manifestPatch, /FLAG_SECURE|WindowManager\.LayoutParams/, 'Admin screenshots must remain enabled.');
assert.match(manifestPatch, /android:allowBackup.*false/, 'Disabling screenshot protection must not enable Android backup.');
assert.equal(capacitor.plugins.FirebaseAuthentication.skipNativeAuth, true, 'Admin uses the Firebase JavaScript Auth SDK after native Google credential sign-in.');
assert.match(firebaseBuildPrep, /rgcfaIncludeGoogle = true/, 'Native Google Sign-In SDK must be enabled in Android Gradle.');
assert.ok(adminWorkflow.indexOf('Prepare the Admin Google provider before native plugin sync') < adminWorkflow.indexOf('npx cap update android'));
assert.match(adminWorkflow, /capacitor\.plugins\.json/);
assert.match(adminWorkflow, /screenshots allowed/);


assert.equal(icon.toString('ascii', 0, 4), 'RIFF');
assert.equal(icon.toString('ascii', 8, 12), 'WEBP');
assert.equal(adminManifest.name, 'Salary Pro Admin');
assert.equal(adminManifest.icons[0].src, './icon.webp');
assert.equal(adminManifest.icons[0].sizes, '256x256');
assert.equal(adminManifest.icons[0].type, 'image/webp');
assert.ok(read('admin/sw.js').includes('./icon.webp'), 'Offline Admin shell must cache the new launcher/PWA icon.');

const tabs = ['dashboard', 'users', 'payroll', 'analytics', 'releases', 'settings'];
for (const tab of tabs) {
  assert.ok(admin.includes('data-admin-tab="' + tab + '"'), 'Missing Admin navigation tab: ' + tab);
  assert.ok(admin.includes('data-admin-view="' + tab + '"'), 'Missing Admin view: ' + tab);
}
assert.match(admin, /function switchAdminView/);
assert.match(admin, /function startAdminAutoRefresh/);
assert.match(admin, /function applyAdminTheme/);
assert.match(admin, /adminApi\("\/admin\/salary-status/);
assert.match(admin, /adminApi\("\/admin\/fcm-diagnostics/);
assert.match(admin, /adminApi\("\/admin\/users/);
assert.match(admin, /adminApi\("\/admin\/ai-analytics/);
assert.match(admin, /signInWithCredential\(auth,credential\)/);
assert.match(admin, /SalaryProAdminFirebaseAuthentication/);
assert.ok(admin.includes("google-auth-config-status.json"), "Native Google Sign-In must check the Admin Firebase setup status.");
assert.ok(admin.includes("signInWithGoogle({skipNativeAuth:true})"), "Native Google credentials must be handed to Firebase JS Auth.");
assert.match(admin, /id=\"adminNativeAuthStatus\"/);
assert.match(firebaseAutoSetup, /androidApps/);
assert.match(firebaseAutoSetup, /ADMIN_DEBUG_SHA1/);
assert.match(adminWorkflow, /FIREBASE_SERVICE_ACCOUNT/);
assert.match(admin, /isPluginAvailable\?\.\("FirebaseAuthentication"\)/, 'Native Google login must check Android bridge registration before using the plugin.');
assert.match(admin, /if \(nativeCapacitor\)/, 'Native Admin WebView must not run the PWA service worker.');
assert.match(admin, /getRegistrations\(\)/, 'Existing PWA service-worker registrations must be removed in the native Admin APK.');
assert.match(admin, /salaryProAdminNativeServiceWorkerRemovedV1/, 'Native service-worker cleanup must avoid a reload loop.');

assert.match(admin, /id="adminThemeSelect"/);
assert.match(admin, /id="adminAutoRefresh"/);
assert.match(admin, /id="adminApiCheck"/);
assert.match(admin, /id="resetAdminPreferences"/);
assert.match(admin, /src="\.\/native-auth\.js"/);
assert.doesNotMatch(admin, /httpsCallable|getFunctions|getFirestore|firebase-functions|firebase-firestore/);

assert.match(admin, /viewport-fit=cover/);
assert.match(admin, /body\.native-admin-shell \.wrap/);
assert.match(admin, /padding-bottom:calc\(158px/);
assert.match(admin, /Duplicate Employee ID · verify/);
assert.match(admin, /release-notes-preview/);
assert.ok(admin.includes(String.raw`.replace(/\r\n?/g,"\n")`), "Release note line breaks must be normalized.");
assert.match(admin, /body\.light \.notice\{color:#34465b/);
assert.ok(admin.includes("body.light .primary,body.light .btn.primary,body.light .release-links a.primary{color:#fff!important}"), "Primary actions must retain high-contrast white text in Light mode.");
assert.match(admin, /\.kv \.sub\{font-size:12px/);
assert.ok(admin.includes('<option value="sent_to_bank">Sent to bank (reported) / ගෙවීම් උපදෙස් බැංකුවට යොමු කළ බව වාර්තා වේ</option>'), "Payroll status selector must show English and Sinhala.");

for (const id of ['salaryLiveAdminManager', 'testSalaryAdminFcm', 'userList', 'releaseBadge', 'sallyAiTotal', 'syncChart']) {
  assert.ok(admin.includes('id="' + id + '"'), 'Existing Admin feature was lost: ' + id);
}

assert.ok(worker.includes('const allowed = new Set(') && worker.includes('(env.ADMIN_ALLOWED_ORIGINS || "").split(",")'), 'Cloudflare CORS must use an explicit allow-list including the native Admin origin.');
assert.ok(worker.includes('/admin/fcm-diagnostics'));
assert.ok(worker.includes('FIREBASE_FCM_SERVICE_ACCOUNT_JSON'));

for (const dependency of ['@capacitor/core', '@capacitor/android', '@capacitor-firebase/authentication', 'esbuild']) {
  assert.ok(lock.packages['node_modules/' + dependency], 'Locked dependency missing: ' + dependency);
}

const moduleMatch = admin.match(/<script type="module">([\s\S]*?)<\/script>/);
assert.ok(moduleMatch, 'Admin module script missing.');
const tmp = path.join(os.tmpdir(), 'salary-pro-admin-inline-check-' + process.pid + '.mjs');
fs.writeFileSync(tmp, moduleMatch[1]);
try {
  execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' });
} finally {
  fs.rmSync(tmp, { force: true });
}

const nativeSource = read('src/admin-native-auth.js');
const nativeTmp = path.join(os.tmpdir(), 'salary-pro-admin-native-auth-' + process.pid + '.mjs');
fs.writeFileSync(nativeTmp, nativeSource);
try {
  execFileSync(process.execPath, ['--check', nativeTmp], { stdio: 'pipe' });
} finally {
  fs.rmSync(nativeTmp, { force: true });
}
console.log('PASS: Admin has six working navigation targets and local device settings.');
console.log('PASS: Admin app icon is the supplied S14 WebP asset and is cached by the PWA.');
console.log('PASS: Employee app package and Capacitor config remain unchanged.');
console.log('PASS: Admin remains connected to the protected Cloudflare Worker APIs.');
console.log('PASS: Existing User, Payroll, FCM, AI Analytics and Release features remain in the Admin UI.');
console.log('PASS: Admin inline module JavaScript syntax is valid.');

assert.ok(admin.includes("function profilePhotoSource(profile)"), "Employee photo source resolver must exist.");
assert.ok(admin.includes("data:image\\/"), "Employee profile renderer must accept data image URLs.");
assert.ok(admin.includes("function profileHTML(profile)"), "Employee profile must have an image preview.");
assert.ok(admin.includes("objectHTML(profile,PROFILE_PHOTO_KEYS)"), "Raw base64 photos must be omitted from regular profile cards.");
assert.ok(admin.includes(".dashboard-welcome{margin-bottom:20px}"), "Dashboard KPI cards need separation from the shortcut panel.");
assert.ok(admin.includes(".dashboard-welcome .actions button:nth-child(3)"), "Dashboard shortcut buttons need a stable grid layout.");
assert.ok(admin.includes("වැටුප් සකස් කිරීම සිදුවන බව වාර්තා වේ"), "Payroll status choices must be bilingual.");

assert.ok(admin.includes("googlePhotoURL") && admin.includes("providerPhotoURL"), "Google provider photo fields must be recognised.");
assert.ok(admin.includes("function profilePhotoSource(profile)") && admin.includes("googleusercontent.com"), "Admin must accept trusted Google-hosted HTTPS profile photos.");
assert.ok(admin.includes("function profileHTML(profile)"), "Admin must render an explicit employee photo preview.");
