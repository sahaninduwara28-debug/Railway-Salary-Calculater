'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const appVersion = html.match(/<meta name="application-version" content="([^"]+)"/)?.[1];
assert.equal(appVersion, pkg.version, 'The hybrid UI must identify itself using the package version.');
assert.equal(pkg.version, appVersion, 'package.json and the in-app version must match.');

// The five primary destinations must exist and map to existing screen IDs.
const nav = html.match(/<nav id="mainBottomNav"[\s\S]*?<\/nav>/)?.[0];
assert.ok(nav, 'The persistent bottom navigation must exist.');
const navItems = [...nav.matchAll(/<button[^>]*class="[^"]*bottom-nav-item[^"]*"[^>]*data-tab="([^"]+)"/g)].map(m => m[1]);
assert.deepEqual(navItems, ['dashboard', 'entries', 'history', 'sally', 'more'],
  'Bottom navigation must contain Home, Calendar, Salary, Sally and More in order.');
for (const id of navItems) {
  assert.ok(html.includes('<section id="' + id + '"'), 'Bottom navigation target must exist: ' + id);
}

// Every existing feature screen remains available; More is additive, not destructive.
const retainedScreens = ['dashboard', 'entries', 'history', 'sally', 'paysheet', 'profile', 'settings', 'about', 'syncCenter'];
for (const id of retainedScreens) {
  assert.ok(html.includes('<section id="' + id + '"'), 'Existing screen must remain available: ' + id);
}
for (const route of ['paysheet', 'profile', 'settings', 'syncCenter', 'about']) {
  assert.ok(new RegExp("tab\\('" + route + "'\\)").test(html),
    'More hub must retain a route to the existing screen: ' + route);
}

// Secondary screens keep the More tab selected; primary screens select their own destination.
assert.match(html, /const primaryTab=\['dashboard','entries','history','sally'\]\.includes\(id\)\?id:'more'/,
  'The router must highlight More for secondary screens.');
assert.ok(html.includes('id="mainBottomNav"') && html.includes('aria-label="Main navigation"'),
  'Bottom navigation must expose an accessible name.');
assert.ok(html.includes('env(safe-area-inset-bottom)'),
  'Bottom navigation must respect the Android/iOS safe area.');

// The fixed dock and footer must be children of the app shell so startup and App Lock
// visibility controls cover them; otherwise navigation can float over the boot gate.
const shellStart = html.indexOf('<div id="appShell"');
const footerStart = html.indexOf('<div class="app-footer', shellStart);
const bottomNavStart = html.indexOf('<nav id="mainBottomNav"', shellStart);
const bottomNavEnd = html.indexOf('</nav>', bottomNavStart);
const deleteDialogStart = html.indexOf('<dialog id="deleteAccountDialog"', bottomNavEnd);
assert.ok(shellStart >= 0 && footerStart > shellStart && bottomNavStart > footerStart &&
  bottomNavEnd > bottomNavStart && deleteDialogStart > bottomNavEnd,
  'Footer and bottom navigation must remain inside appShell before global dialogs.');
assert.equal(html.slice(bottomNavEnd + '</nav>'.length, deleteDialogStart).trim(), '</div>',
  'appShell must close immediately after the bottom navigation.');
assert.ok(html.includes('.max-w-6xl{padding-bottom:calc(180px + env(safe-area-inset-bottom))!important}'),
  'Scrollable app content must reserve the dock height plus device safe-area inset.');

// Required profile data, settings navigation and notification diagnostics must remain visible.
for (const id of ['photoFile','p_name','p_nic','p_dob','p_gender','p_phone','p_employeeId','pNicStatus',
  'gPhoto','gPhotoStatus','g_name','g_nic','g_dob','g_gender','g_phone','g_emp','gNicStatus']) {
  assert.ok(html.includes('id="'+id+'"'), 'Profile completion control must remain: '+id);
}
assert.ok(html.includes('id="settingsHome"') && html.includes('class="settings-home-group"') &&
  html.includes('oninput="filterSettings(this.value)"'),
  'Grouped Settings navigation and search must remain present.');
assert.ok(html.includes('id="notificationChannelDiagnosticStatus"') &&
  html.includes('onclick="inspectSalaryProNotificationChannels()"') &&
  html.includes('onclick="sendTestNotification()"'),
  'Notification diagnostics and Test Notification controls must remain present.');


// Existing dashboard render targets and data destinations must remain untouched.
const dashboardTargets = [
  'monthPick', 'dashboardCalendarDone', 'dashboardCalendarImportStatus',
  'net', 'otTotal', 'otHint', 'incentive', 'leaveCount',
  'smartInsightsCard', 'smartInsightsGrid', 'startupWarning', 'startupWarningText',
  'annualLeaveCard', 'annualLeaveQuotaLabel', 'annualLeaveSummary',
  'breakdown', 'salaryChart', 'otLedgerRows', 'dashEntries'
];
for (const id of dashboardTargets) {
  assert.ok(html.includes('id="' + id + '"'), 'Existing dashboard render target must remain: ' + id);
}
assert.ok(html.includes('onclick="importDashboardCalendar()"'), 'Calendar import action must remain connected.');
assert.ok(html.includes('onclick="openEntry()"'), 'Add-entry action must remain connected.');
assert.ok(html.includes('id="net"'), 'The salary calculation output must remain present.');

// Existing theme switching is preserved and the two theme variants receive UI tokens.
assert.ok(html.includes('onclick="toggleTheme()"'), 'Existing theme toggle must remain available.');
assert.ok(html.includes('body.light{--bg:'), 'Existing light theme variables must remain available.');
assert.ok(html.includes('body.light #mainBottomNav.main-bottom-nav'), 'The new dock must have a light-theme treatment.');
assert.ok(html.includes('#dashboard .dashboard-stat-primary'), 'Dashboard primary salary card styling must exist.');
assert.ok(html.includes('#dashboard .dashboard-content-grid'), 'Dashboard responsive content layout must exist.');

// Guard against duplicate HTML IDs introduced by this redesign.
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
const duplicateIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
assert.deepEqual(duplicateIds, [], 'The UI redesign must not introduce duplicate IDs.');

// First-run onboarding must be a guided, resumable sequence without removing existing auth/profile/calendar handlers.
const onboardingSteps = [0, 1, 2, 3, 4, 5, 7];
for (const step of onboardingSteps) {
  assert.ok(html.includes('id="onboardingStep-' + step + '"'), 'Onboarding step must exist: ' + step);
}
for (const fn of [
  'startPremiumOnboarding', 'onboardingShowStep', 'onboardingAcceptLegal',
  'onboardingGoogleLogin', 'onboardingConnectCalendar', 'onboardingContinueOffline',
  'onboardingSkipPermissions', 'updateOnboardingProgressLabel',
  'requestSalaryProCameraPermission', 'requestSalaryProNotificationPermission',
  'finishPremiumOnboarding'
]) {
  assert.ok(html.includes('function ' + fn + '(') || html.includes('async function ' + fn + '('),
    'Onboarding action must exist: ' + fn);
}
for (const id of ['onboardingPrivacyCheck', 'onboardingTermsCheck', 'onboardingGoogleStatus',
  'onboardingCalendarStatus', 'onboardingProgressFill', 'onboardingStepLabel',
  'cameraPermissionStatus', 'notificationPermissionStatus']) {
  assert.ok(html.includes('id="' + id + '"'), 'Onboarding control/status must exist: ' + id);
}
assert.ok(html.includes("localStorage.setItem('salaryProLegalConsentV1'"),
  'Onboarding legal acceptance must use the existing versioned consent record.');
assert.ok(html.includes("localStorage.setItem('salaryProOnboardingFlowV2','1')"),
  'Onboarding completion must be persisted to avoid showing the guide repeatedly.');
assert.ok(html.includes("localStorage.setItem('salaryProOnboardingStepV2'"),
  'Onboarding progress must be resumable after app restarts.');
assert.ok(html.includes('await loginGoogle()'), 'The new Google step must reuse the existing Google authentication flow.');
assert.ok(html.includes('await connectGoogleCalendar()'), 'The new Calendar step must reuse the existing Calendar authorization flow.');
assert.ok(html.includes('onclick="requestSalaryProCameraPermission()"'), 'The onboarding must offer optional Camera permission.');
assert.ok(html.includes('onclick="requestSalaryProNotificationPermission()"'), 'The onboarding must offer optional Notification permission.');
assert.ok(html.includes('onclick="onboardingSkipPermissions()"'), 'Users must be able to skip optional permissions.');
assert.ok(html.includes("if(premiumOnboardingActive){document.getElementById('profileGate')?.classList.add('hidden');onboardingShowStep(7)}"),
  'Saving the existing secure profile must advance to the guide rather than jumping straight to the dashboard.');
assert.ok(html.includes('premiumOnboardingStep===6'), 'The existing secure profile gate must occupy onboarding stage 6.');
assert.ok(html.includes('Math.min(7,Number(step)||0)') && html.includes('of 8'), 'The onboarding progress controller must count all eight stages.');
assert.ok(html.includes("'Camera access':'කැමරා අවසරය'"), 'Camera permission copy must have a Sinhala translation.');
assert.ok(html.includes("'Allow Notifications':'දැනුම්දීම් සඳහා අවසර දෙන්න'"), 'Notification permission copy must have a Sinhala translation.');
assert.ok(html.includes('function enforceProfile(){const g=document.getElementById(\'profileGate\')'),
  'Existing profile enforcement must remain present.');
assert.ok(html.includes('function profileError(p)'), 'Existing profile validation must remain present.');
assert.ok(html.includes('function saveGate()'), 'Existing secure profile-save action must remain present.');
assert.ok(html.includes('function connectGoogleCalendar()'), 'Existing Calendar connection implementation must remain present.');
assert.ok(html.includes('function loginGoogle()'), 'Existing Google sign-in implementation must remain present.');
assert.ok(html.includes('prefers-reduced-motion:reduce'), 'Onboarding animations must respect reduced-motion preferences.');
assert.ok(html.includes('env(safe-area-inset-top)'), 'Onboarding must respect the mobile safe area.');
console.log('PASS current app version metadata and package version');
console.log('PASS five-tab bottom navigation and More routes');
console.log('PASS eight-stage resumable onboarding with Sinhala translations and optional device permissions');
console.log('PASS all existing feature screens remain available');
console.log('PASS dashboard salary, leave, OT and chart render targets remain');
console.log('PASS dark/light theme and safe-area navigation styles');

assert.ok(html.includes('#dashboard .dashboard-month-actions #monthPick{'),
  'The dashboard month picker must receive a responsive full-width treatment.');
assert.ok(html.includes('#dashboard .dashboard-month-actions .dashboard-calendar-done{'),
  'The calendar import action must fit within the mobile viewport.');
assert.ok(html.includes('#dashboard .dashboard-stat-leave{'),
  'The leave KPI must be rebalanced instead of leaving an orphaned half-row tile.');
assert.ok(html.includes('#sally #sallyCloudAiToggle+span'),
  'Sally optional cloud-AI consent text must wrap cleanly beside its checkbox.');
assert.ok(html.includes('.app-footer{'),
  'The app footer must leave enough room above the fixed bottom navigation.');

// Profile editor uses a structured responsive layout without changing save semantics.
for (const token of ['profile-hero-card','profile-hero-header','profile-photo-actions',
  'profile-form-grid','profile-actions']) {
  assert.ok(html.includes(token), 'Profile UI refinement must include '+token);
}
assert.ok(html.includes('#profile .profile-form-grid{') &&
  html.includes('@media(max-width:540px){') &&
  html.includes('#profile .profile-form-grid{grid-template-columns:minmax(0,1fr);gap:12px}'),
  'Profile fields must collapse to a single readable column on narrow phones.');
assert.ok(html.includes('id="settingsHome"') && html.includes('class="settings-home-group"'),
  'Grouped Settings UI must remain available.');
assert.ok(html.includes('id="notificationChannelDiagnosticStatus"') &&
  html.includes('onclick="inspectSalaryProNotificationChannels()"') &&
  html.includes('onclick="sendTestNotification()"'),
  'Notification diagnostics remain connected to the Settings UI.');



assert.ok(html.includes('class="tabview hidden entries-view"'), 'Attendance screen must retain the new responsive entries-view.');
assert.ok(html.includes('id="attendanceCalendar"') && html.includes('id="allEntries"'), 'Attendance calendar and entries table render targets must remain.');
assert.match(html, /@media\(max-width:620px\)[\s\S]*?#entries \.overflow-x-auto tbody tr,[\s\S]*?#history \.overflow-x-auto tbody tr,[\s\S]*?#paysheet \.overflow-x-auto tbody tr\{[\s\S]*?display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, 'Attendance, salary history and paysheet tables must convert into mobile row cards.');
assert.ok(html.includes('class="tabview hidden paysheet-view"'), 'Paysheet screen must retain its dedicated workflow styling.');
assert.ok(html.includes('paysheet-step-heading') && html.includes('paysheet-saved-card'), 'Paysheet capture, verification and saved sheets must have step hierarchy.');
for (const id of ['paysheetFile','paysheetPreview','paysheetText','ps_basic','ps_cola','ps_inc','ps_ot','ps_bata','ps_epf','ps_ded','ps_net','ps_month','paysheetCompare','paysheetRows']) {
  assert.ok(html.includes('id="'+id+'"'), 'Paysheet OCR/verification target must remain: '+id);
}
assert.ok(html.includes('class="tabview hidden profile-view"'), 'Profile must retain its dedicated mobile form layout.');
for (const id of ['p_name','p_nic','p_phone','p_employeeId','p_workplace','p_designation','p_address','p_email','profileAvatar','profilePreview']) {
  assert.ok(html.includes('id="'+id+'"'), 'Profile control/preview must remain: '+id);
}
for (const [label,id] of [['Full name / සම්පූර්ණ නම *','p_name'],['NIC number / ජාතික හැඳුනුම්පත් අංකය *','p_nic'],['Phone number / දුරකථන අංකය *','p_phone'],['Employee ID / සේවක අංකය *','p_employeeId']]) {
  assert.ok(html.includes('for="'+id+'"'), 'Profile form label must be associated with '+id);
}
assert.ok(html.includes('class="tabview hidden space-y-4 sally-view"'), 'Sally screen must retain its own responsive layout.');
for (const id of ['sallyCloudAiToggle','sallyResearchConsent','sallyInternetLearning','sallyChatLog','sallyInput','sallySendBtn']) {
  assert.ok(html.includes('id="'+id+'"'), 'Sally capability or chat target must remain: '+id);
}
assert.ok(html.includes('#sally .sally-quick{'), 'Sally quick actions must use a responsive grid.');
assert.ok(html.includes('class="tabview hidden space-y-4 sync-center-view"'), 'Sync Center must retain its own hierarchy styles.');
for (const id of ['cloudConsentCard','cloudConsentCheck','cloudConsentAcceptBtn','syncNetworkStatus','cloudStatus','autoSyncToggle','lastSyncLabel','syncProgressBar','syncProgressText','firebaseConfig','emailAuthEmail','emailAuthPassword','legalPrivacyCheck','legalTermsCheck','emailAuthStatus']) {
  assert.ok(html.includes('id="'+id+'"'), 'Sync Center consent/status/auth target must remain: '+id);
}
assert.ok(html.includes('#syncCenter #cloudConsentCard>p{') && html.includes('#syncCenter .sync-status-card #cloudStatus{'),
  'Sync Center privacy and status panels must have clearer hierarchy.');
assert.ok(html.includes('#entries #attendanceCalendar .calendar-day{'), 'Attendance day cells must be touch-friendly on mobile.');

assert.ok(html.includes('html[lang="si"] #entries .overflow-x-auto tbody td:nth-child(1):before{content:"දිනය"}'),
  'Attendance row labels must localize in Sinhala mode.');
assert.ok(html.includes('html[lang="si"] #history .overflow-x-auto tbody td:nth-child(2):before{content:"ශුද්ධ වැටුප"}'),
  'Salary history labels must localize in Sinhala mode.');
assert.ok(html.includes('html[lang="si"] #paysheet .overflow-x-auto tbody td:nth-child(4):before{content:"වෙනස"}'),
  'Paysheet comparison labels must localize in Sinhala mode.');


assert.ok(html.includes('#appShell.max-w-6xl{'),
  'The app shell must provide Android/iOS status-bar safe-area clearance.');
assert.ok(html.includes('padding-top:max(calc(20px + env(safe-area-inset-top)),44px)!important;'),
  'The top application content must not sit beneath the Android status bar.');
assert.ok(html.includes('#dashboard #breakdown{'),
  'Salary breakdown must use a single-column layout on compact mobile screens.');
assert.ok(html.includes('grid-template-columns:minmax(0,1fr)!important;'),
  'Salary breakdown values must not become cramped in two narrow columns.');
assert.ok(html.includes('margin-bottom:calc(158px + env(safe-area-inset-bottom))!important;'),
  'The footer must clear the fixed bottom navigation dock.');


/* Settings Subpages Hybrid Smart UI regression coverage */
for (const page of ['salary','calendar','appearance','reminders','data','developer','updates']) {
  assert.ok(html.includes('id="settingsPage-'+page+'"'), 'Existing settings subpage must remain: '+page);
}
assert.ok(html.includes('#settings .settings-subpage>.card,'), 'All settings cards must share the V3.6.0 glass system.');
assert.ok(html.includes('#settingsPage-salary #settingsForm{'), 'Salary and leave configuration must receive responsive form layout.');
assert.ok(html.includes('id="settingsForm"') && html.includes('id="payrollEarningItems"') && html.includes('id="payrollDeductionItems"') && html.includes('id="payrollMonthlyInputs"'),
  'Salary settings and dynamic payroll inputs must remain.');
assert.ok(html.includes('#settingsPage-calendar #calendarSettingsCard'), 'Google Calendar connection card must be styled.');
for (const id of ['calendarConnectionStatus','calendarHistoryDialog','calendarHistoryMonthList','calendarHistoryPickerStatus']) {
  assert.ok(html.includes('id="'+id+'"'), 'Google Calendar connection/history target must remain: '+id);
}
assert.ok(html.includes('#settingsPage-appearance .settings-search-item>div:first-child'), 'Appearance preference card must receive a dedicated layout.');
for (const id of ['calendarWeekStart','reducedMotionToggle','hapticFeedbackToggle']) {
  assert.ok(html.includes('id="'+id+'"'), 'Appearance preference control must remain: '+id);
}
assert.ok(html.includes('#settingsPage-reminders .notification-option'), 'Reminder schedules must use responsive option cards.');
for (const id of ['notifyAttendanceEnabled','notifyAttendanceTime','notifySalaryEnabled','notifySalaryDay','notifyOtEnabled','notifyOtTime','notifyWeeklyEnabled','notificationScheduleStatus']) {
  assert.ok(html.includes('id="'+id+'"'), 'Reminder schedule control/status must remain: '+id);
}
assert.ok(html.includes('#settingsPage-data .settings-search-item>div:first-child>div.flex.flex-wrap'), 'Backup actions must use a responsive action grid.');
for (const id of ['restoreFile','confirmDeleteToggle']) {
  assert.ok(html.includes('id="'+id+'"'), 'Data management control must remain: '+id);
}
assert.ok(html.includes('#developerDiagnosticsDialog::backdrop'), 'Developer diagnostics dialog must receive the secure glass treatment.');
for (const id of ['developerDiagnosticsGate','developerDiagnosticsDialog','developerDiagnosticsPasscode','developerDiagnosticsEnabled','developerDiagnosticsPreview']) {
  assert.ok(html.includes('id="'+id+'"'), 'Developer diagnostics protected control must remain: '+id);
}
assert.ok(html.includes('#settingsPage-updates #appUpdateStatus'), 'App update status panel must receive clear visual hierarchy.');
for (const id of ['appUpdateBadge','appUpdateCurrentVersion','appUpdateLatestVersion','appUpdateStatus','appUpdateCheckButton','appUpdateDownloadLink','appUpdateReleaseLink','appUpdateReleaseNotes']) {
  assert.ok(html.includes('id="'+id+'"'), 'App update control/status must remain: '+id);
}


assert.ok(html.includes('padding-bottom:calc(184px + env(safe-area-inset-bottom))!important;'),
  'Mobile app shell must leave enough scroll clearance below all screens for the fixed bottom dock.');
assert.ok(html.includes('#entries #attendanceCalendar .day-items span{\n    font-size:8px;'),
  'Attendance status tags must remain legible on narrow phones.');
assert.ok(html.includes('#profile label{\n    font-size:12px;'),
  'Profile labels must remain readable on mobile.');
assert.ok(html.includes('#sally #sallyCloudAiToggle+span,'),
  'Sally consent copy must be clearly readable next to its controls.');
assert.ok(html.includes('#settingsPage-reminders .notification-option input[type="time"],'),
  'Reminder time controls must receive touch-sized mobile inputs.');
assert.ok(html.includes('#syncCenter.sync-center-view{padding-bottom:18px}'),
  'Sync Center must retain scroll clearance above the dock.');


/* V3.6.0 semantic colour system regression coverage */
for (const token of ['--v36-blue:#3986ff','--v36-green:#2fc795','--v36-cyan:#29b8d8','--v36-violet:#8b79f6','--v36-amber:#f2b84b','--v36-coral:#f06b78']) {
  assert.ok(html.includes(token), 'The shared semantic colour token must exist: '+token);
}
for (const tag of ['attendance-tag-duty','attendance-tag-bata','attendance-tag-cas','attendance-tag-med','attendance-tag-half','attendance-tag-short','attendance-tag-ot']) {
  assert.ok(html.includes(tag), 'Attendance status must keep its semantic colour class: '+tag);
}
assert.ok(html.includes('#dashboard .dashboard-stat-ot .value{color:var(--v36-cyan-ink)}'),
  'Overtime KPI must use the cyan semantic accent.');
assert.ok(html.includes('#dashboard .dashboard-stat-incentive .value{color:var(--v36-violet-ink)}'),
  'Incentive KPI must use the violet semantic accent.');
assert.ok(html.includes('#dashboard .dashboard-stat-leave .value{color:var(--v36-amber-ink)}'),
  'Leave KPI must use the amber semantic accent.');
assert.ok(html.includes('#dashboard .dashboard-stat-primary .value{color:var(--txt)}'),
  'Net salary must preserve high-contrast primary text.');
assert.ok(html.includes('body.light{\n  --v36-blue-soft:'),
  'The accent palette must provide a dedicated light-theme variant.');
assert.ok(html.includes('css.getPropertyValue(\'--v36-chart-accent\')'),
  'The salary trend chart must use the semantic blue accent token.');
assert.ok(html.includes('#settings .settings-app-icon.security{background:linear-gradient(145deg,#e5ae4d,#bc7822)}'),
  'Settings category icon tiles must use the shared accent palette.');
assert.ok(html.includes('#entries .flex.flex-wrap.gap-3.subtle.text-xs.mt-3>span:before{'),
  'Calendar legend must show coloured status markers.');

// Two transparent train cutouts must run one after another inside the dock, never together.
const dockStart = html.indexOf('<nav id="mainBottomNav"');
const trainStage = html.indexOf('id="railwayTrainStage"', dockStart);
const dockEnd = html.indexOf('</nav>', dockStart);
assert.ok(dockStart >= 0 && trainStage > dockStart && dockEnd > trainStage &&
  trainStage < dockEnd, 'Railway train animation must live inside the fixed bottom navigation dock.');
assert.ok(html.includes('src="./assets/railway/s14-train.webp"') &&
  html.includes('src="./assets/railway/steam-train.webp"'),
  'S14 and steam locomotive must use separate local transparent assets.');
assert.ok(html.includes('railway-s14-pass 14s linear infinite') &&
  html.includes('railway-steam-pass 14s linear infinite'),
  'S14 and steam trains must use the same sequential looping cycle.');
assert.ok(html.includes('@keyframes railway-s14-pass') &&
  html.includes('45%{opacity:1;left:0;transform:translate(-100%,-50%)}') &&
  html.includes('48%,100%{opacity:0;left:0;transform:translate(-110%,-50%)}') &&
  html.includes('0%,51%{opacity:0;left:100%;transform:translate(0,-50%)}'),
  'Steam train must stay hidden until S14 has completely exited the compact viewport.');
assert.ok(html.includes('@keyframes railway-wheel-turn') &&
  html.includes('animation:railway-wheel-turn .48s linear infinite') &&
  html.includes('railway-side-rod-turn'),
  'Train wheel spokes and steam locomotive side rods must visibly rotate.');
assert.ok(html.includes('background:transparent!important') &&
  html.includes('@media(prefers-reduced-motion:reduce)') &&
  html.includes('id="railwayTrainStage"'),
  'Train stage must have no scenery/background and must respect reduced motion.');
assert.ok(html.includes('grid-template-rows:auto 56px'),
  'The bottom navigation must reserve only a compact 56px train row.');
assert.ok(html.includes('width:min(68%,260px);height:56px;min-height:56px;overflow:hidden;'),
  'The train viewport must stay confined to a small right-aligned part of the dock.');
assert.ok(html.includes('height:48px;width:calc(48px * var(--railway-train-ratio))'),
  'Train assets must render at a compact 48px height.');
assert.ok(html.includes('left:100%;transform:translate(0,-50%)') &&
  html.includes('left:0;transform:translate(-100%,-50%)'),
  'Each train must travel fully across the clipped stage instead of stopping near its left edge.');
assert.ok(html.includes('calc(180px + env(safe-area-inset-bottom))'),
  'Scrollable content must reserve room for the compact two-row navigation dock.');

console.log('PASS no duplicate HTML IDs');
