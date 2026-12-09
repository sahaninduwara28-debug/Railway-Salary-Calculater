'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const appVersion = html.match(/<meta name="application-version" content="([^"]+)"/)?.[1];
assert.equal(appVersion, '3.6.0', 'The hybrid UI branch must identify itself as V3.6.0.');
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

console.log('PASS V3.6.0 version metadata and package version');
console.log('PASS five-tab bottom navigation and More routes');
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

console.log('PASS no duplicate HTML IDs');
