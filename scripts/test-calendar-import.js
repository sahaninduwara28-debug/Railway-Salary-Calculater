#!/usr/bin/env node
/**
 * Integration-style tests for the production Google Calendar import function.
 * The function is extracted from www/index.html and executed with mocked
 * network/auth/storage boundaries; no real Google account or network is used.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const start = html.indexOf('const CAL_KW=');
const end = html.indexOf('async function autoCalendarSync(', start);
if (start < 0 || end < 0) throw new Error('Could not locate Calendar production functions');
const source = html.slice(start, end);

// UI wiring regression: Calendar connection belongs in Settings, not Sync Center,
// and the status shown there must reflect the active account/device connection.
const settingsStart = html.indexOf('<section id="settings"');
const settingsEnd = html.indexOf('</section>', settingsStart);
const syncStart = html.indexOf('<section id="syncCenter"');
const syncEnd = html.indexOf('</section>', syncStart);
if (settingsStart < 0 || settingsEnd < 0 || syncStart < 0 || syncEnd < 0) {
  throw new Error('Could not locate Settings and Sync Center sections');
}
const settingsMarkup = html.slice(settingsStart, settingsEnd);
const syncMarkup = html.slice(syncStart, syncEnd);
assert.match(settingsMarkup, /id="calendarSettingsCard"/, 'Google Calendar card must be in Settings');
const settingsPages = ['salary','calendar','security','appearance','reminders','data','developer'];
for (const page of settingsPages) {
  assert.match(settingsMarkup, new RegExp('id="settingsPage-' + page + '"'), 'Settings must include the ' + page + ' subpage');
  assert.match(settingsMarkup, new RegExp("openSettingsPage\\('" + page + "'\\)"), 'Settings home must navigate to the ' + page + ' subpage');
}
assert.match(settingsMarkup, /class="settings-home-group"/, 'Settings home must use grouped iOS-style categories');
assert.match(settingsMarkup, /class="settings-back-button"[^>]*onclick="closeSettingsPage\(\)"/, 'Every subpage must provide a back-to-Settings control');
assert.match(html, /function openSettingsPage\(key\)/, 'Settings subpage navigation handler must exist');
assert.match(html, /function closeSettingsPage\(\)/, 'Settings back navigation handler must exist');
assert.equal((html.match(/function filterSettings\(/g) || []).length, 1, 'Only one Settings search filter may exist');
assert.match(settingsMarkup, /id="settingsForm"/, 'Salary configuration form must be preserved');
assert.match(settingsMarkup, /id="calendarHistoryDialog"/, 'Historical Calendar month picker must be preserved');
assert.match(settingsMarkup, /id="appLockToggle"/, 'App Lock control must be preserved');
assert.match(settingsMarkup, /id="notifyAttendanceEnabled"/, 'Reminder preferences must be preserved');
assert.match(settingsMarkup, /id="restoreFile"/, 'Backup restore control must be preserved');
assert.match(settingsMarkup, /id="developerDiagnosticsDialog"/, 'Developer diagnostics dialog must be preserved');
assert.match(html, /iOS Settings-inspired navigation and grouped subpages/, 'iOS-inspired Settings styling must be included');
assert.match(html, /Object\.assign\(SI_TEXT,\{[\s\S]*?'Salary & Leave':'වැටුප් සහ නිවාඩු'/, 'New Settings labels must have Sinhala translations');
assert.match(settingsMarkup, /id="calendarWeekStart"/, 'Appearance settings must include calendar week start preference');
assert.match(settingsMarkup, /id="reducedMotionToggle"/, 'Appearance settings must include reduced motion preference');
assert.match(settingsMarkup, /id="hapticFeedbackToggle"/, 'Appearance settings must include haptic feedback preference');
assert.match(settingsMarkup, /id="confirmDeleteToggle"/, 'Data settings must include delete confirmation preference');
assert.match(html, /function renderAppPreferences\(\)/, 'App preferences renderer must exist');
assert.match(html, /function setAppPreference\(name,enabled\)/, 'App preferences must be persisted');
assert.match(html, /salaryProConfirmDelete.*confirm\('Delete this record\?'\)/, 'Delete confirmation preference must control attendance record deletion');
assert.match(html, /salaryProReducedMotion/, 'Reduced motion preference must be persisted');
assert.match(html, /navigator\.vibrate\(8\)/, 'Haptic feedback must be supported on compatible devices');
assert.match(html, /function saveCalendarWeekStart\(value\)/, 'Calendar week-start preference handler must exist');
assert.match(html, /weekStart\+7\)%7/, 'Attendance calendar must offset dates for chosen first weekday');
assert.match(html, /attendanceCalendarWeekdays/, 'Attendance calendar weekday labels must be dynamically rendered');
assert.match(html, /'Haptic Feedback':'ස්පර්ශ කම්පන ප්‍රතිචාර'/, 'New app preference labels must be translated into Sinhala');


assert.match(settingsMarkup, /id="calendarConnectionStatus"/, 'Calendar status must be visible in Settings');
const monthPickIndex = html.indexOf('id="monthPick"');
const monthPickMarkup = html.slice(monthPickIndex - 260, monthPickIndex + 420);
assert.match(monthPickMarkup, /id="dashboardCalendarDone"/, 'Dashboard Done shortcut must sit beside the month picker');
assert.match(monthPickMarkup, /onclick="importDashboardCalendar\(\)"/, 'Dashboard Done shortcut must call its importer handler');
assert.match(html, /async function importDashboardCalendar\(/, 'Dashboard shortcut must have an async handler');
assert.match(html, /let calendarImportBusy=false/, 'Current-month and historical Calendar imports must share a concurrency guard');
assert.match(html, /calendarConnectBusy=false/, 'Repeated Calendar connect taps must be ignored while a request is active');
const connectHandlerStart = html.indexOf('async function connectGoogleCalendar(){');
const disconnectHandlerStart = html.indexOf('async function disconnectGoogleCalendar(){', connectHandlerStart);
assert(connectHandlerStart >= 0 && disconnectHandlerStart > connectHandlerStart, 'Calendar connect handler must be bounded before disconnect');
const connectionHandler = html.slice(connectHandlerStart, disconnectHandlerStart);
assert(connectionHandler.includes("stage='native-calendar-authorization'"), 'Native Calendar authorization must report its diagnostic stage');
assert(connectionHandler.includes("recordError('calendar.connection.failed',e,{operation:'connect',stage"), 'Calendar connect failures must include their failing stage');

assert.match(html, /\.dashboard-month-actions \.dashboard-calendar-done\{[^}]*width:58px;[^}]*min-height:44px/, 'Dashboard Done shortcut must stay visually compact with an accessible touch height');
const dashboardImportHandler = html.match(/async function importDashboardCalendar\(\)\{([\s\S]*?)\n\}\nasync function autoCalendarSync/);
assert.ok(dashboardImportHandler, 'Dashboard Calendar handler must be bounded before auto sync');
assert.match(dashboardImportHandler[1], /const selectedMonth=month\(\)/, 'Dashboard shortcut must use the selected dashboard month');
assert.match(dashboardImportHandler[1], /await importCalendarMonths\\(\\[selectedMonth,\\.\\.\\.otHistoryMonths\\],true,\\{otOnlyMonths:otHistoryMonths\\}\\)/, 'Dashboard shortcut must import the configured OT source month using OT-only history mode');
assert.match(dashboardImportHandler[1], /await importCalendar\\(true\\)/, 'Zero-delay Dashboard import must retain its normal selected-month path');
assert.match(settingsMarkup, /onclick="importLastTwelveCalendarMonths\(\)"/, 'Settings must expose last-12-month import');
assert.match(settingsMarkup, /onclick="openCalendarMonthPicker\(\)"/, 'Settings must expose selectable historical months');
assert.match(html, /function buildCalendarHistoryEntries\(/, 'Historical importer must parse events across selected months');
assert.match(html, /function calendarRecentMonths\(/, 'Historical importer must create the rolling month list');
assert.match(html, /maxResults=2500/, 'Calendar import must request the documented maximum page size');
assert.doesNotMatch(syncMarkup, /id="calendarConnectionStatus"/, 'Sync Center must not contain a duplicate Calendar card');
assert.match(html, /function renderCalendarSettings\(/, 'Account-aware Calendar status renderer must exist');
assert.match(html, /renderCalendarSettings\(\)/, 'Settings tab must refresh Calendar connection status');

assert.match(html, /window\.SalaryProCalendarAuthorization/, 'Android Calendar must use the on-device authorization bridge');
assert.match(html, /getCalendarAccessToken/, 'Silent Calendar sync must use non-interactive authorization');
assert.match(html, /calendar\.events\.owned\.readonly/, 'Calendar must request the owned-calendar read-only events scope');
assert.doesNotMatch(html, /calendar\.events\.readonly(?!\.owned)/, 'Calendar must not request the broader all-calendars events scope');
assert.doesNotMatch(html, /window\.SalaryProGoogleAuth/, 'The legacy server-auth-code bridge must not be used');
const connectStart = html.indexOf('async function connectGoogleCalendar(){');
const disconnectStart = html.indexOf('async function disconnectGoogleCalendar(){', connectStart);
assert(connectStart >= 0 && disconnectStart > connectStart, 'Calendar connect/disconnect functions must exist');
const connectSource = html.slice(connectStart, disconnectStart);
assert.doesNotMatch(connectSource, /httpsCallable|serverAuthCode|GOOGLE_WEB_CLIENT_ID/, 'Android Calendar connect must not use Firebase Functions or server auth codes');

assert.ok(html.includes('firebasejs/12.8.0/'), 'Firebase JS SDK must support request AbortSignal for Sally cancellation');
const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
assert.equal(packageJson.dependencies.firebase, '^11.2.0', 'root Firebase dependency must stay compatible with Capacitor Firebase App Check 7.x');
assert.equal(packageJson.dependencies['@capacitor-firebase/app-check'], '7.5.0', 'Capacitor 7 App Check native plugin must be preserved');
const cloudFunctions = fs.readFileSync(path.join(__dirname, '..', 'functions', 'index.js'), 'utf8');
new vm.Script(cloudFunctions, { filename: 'functions/index.js' });

assert.match(cloudFunctions, /redirect_uri:\s*''/, 'Android server auth-code exchange must include an empty redirect URI');
assert.match(cloudFunctions, /function getCalendarOAuthCredentials\(/, 'Calendar OAuth secrets must be validated before token exchange');
assert.match(cloudFunctions, /GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET/, 'Missing Calendar secrets must produce an actionable Functions error');
assert.match(cloudFunctions, /Google rejected the Calendar authorization:/, 'Google OAuth errors must be returned with safe diagnostics');
assert.match(html, /SALLY_GEMINI_PRIMARY_TIMEOUT_MS=15000/, 'Primary Sally Cloud AI request must allow 15 seconds before fallback');
assert.match(html, /SALLY_GEMINI_FALLBACK_TIMEOUT_MS=8000/, 'Sally fallback request must have a bounded wait');
assert.match(html, /generateContent\(prompt,\{signal:controller\.signal\}\)/, 'Sally Cloud AI requests must support cancellation');
assert.match(html, /sallyRequestController\.abort\(\)/, 'Clearing Sally conversation must abort an in-flight Gemini request');
assert.match(html, /code==='functions\/internal'/, 'Calendar internal errors must display a diagnostic guidance message');

function createContext(pages, initialEntries) {
  const store = new Map();
  const alerts = [];
  const calendarStatus = { textContent: 'Calendar not connected.' };
  const dashboardDoneButton = { disabled: false, textContent: 'Done' };
  const dashboardStatus = { textContent: '', classList: { remove: () => {} } };
  const cloudCalls = [];
  const fetchCalls = [];
  let page = 0;
  const context = {
    CAL_KW: undefined,
    document: { getElementById: id => ({
      calendarConnectionStatus: calendarStatus,
      dashboardCalendarDone: dashboardDoneButton,
      dashboardCalendarImportStatus: dashboardStatus,
    })[id] || null },
    window: {
      _fnMod: { httpsCallable: (fn, name) => async payload => {
        cloudCalls.push({ name, payload });
        if (name === 'getGoogleCalendarEvents') return { data: { items: pages.flatMap(item => item.items || []) } };
        return { data: { connected: true } };
      } },
      SalaryProCalendarAuthorization: {
        authorizeCalendar: async () => ({ authorized: true, accessToken: 'native-mock-token' }),
        getCalendarAccessToken: async () => ({ authorized: true, accessToken: 'native-mock-token' }),
        disconnectCalendar: async () => ({ disconnected: true }),
      },
    },
    functions: {},
    auth: {},
    user: { uid: 'test-user' },
    calToken: null,
    state: { entries: initialEntries.map(x => ({ ...x })), settings: { otDelay: 0 } },
    localStorage: {
      getItem: key => store.has(key) ? store.get(key) : null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: key => store.delete(key),
    },
    isNativeCapacitor: () => false,
    acquireCalendarAccessToken: async () => { context.calToken = 'mock-token'; },
    month: () => '2026-01',
    monthNow: '2026-01',
    lang: 'en',
    validDateString: value => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const d = new Date(value + 'T00:00:00Z');
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
    },
    fetch: async (url, options = {}) => {
      fetchCalls.push({ url: String(url), options });
      const item = pages[Math.min(page++, pages.length - 1)];
      return { status: item.status || 200, ok: (item.status || 200) >= 200 && (item.status || 200) < 300,
        json: async () => ({ items: item.items || [], nextPageToken: item.nextPageToken }) };
    },
    persist: () => true,
    persistAndConfirm: async () => true,
    render: () => {},
    localDateString: () => '2026-12-02',
    alert: message => alerts.push(String(message)),
    confirm: message => { context.lastPreview = String(message); return true; },
    console: { warn: () => {}, error: () => {} },
    encodeURIComponent,
    Date,
    Math,
    String,
    Number,
    RegExp,
  };
  context.calendarStatus = calendarStatus;
  context.otSourceMonthForPayout = value => {
    const parts=String(value||'').split('-').map(Number);
    if(parts.length!==2||!parts[0]||!parts[1])return '';
    const d=new Date(parts[0],parts[1]-1-Number(context.state.settings?.otDelay||0),1);
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return { context, alerts, store, calendarStatus, dashboardDoneButton, dashboardStatus, cloudCalls, fetchCalls, getPage: () => page };
}

async function test(name, fn) {
  await fn();
  process.stdout.write('PASS ' + name + '\\n');
}

(async () => {
  let passed = 0;
  async function check(name, fn) { await test(name, fn); passed++; }

  await check('Dashboard Done button imports only the month selected in Month Picker without a second confirmation', async () => {
    const { context: c, fetchCalls, dashboardDoneButton, dashboardStatus, alerts } = createContext([{
      items: [{ id: 'dashboard-shortcut-event', summary: 'Duty roster', start: { date: '2025-11-06' }, end: { date: '2025-11-07' } }]
    }], []);
    c.month = () => '2025-11';
    c.state.settings.otDelay = 0;
    const result = await c.importDashboardCalendar();
    assert.equal(result, true);
    assert.equal(fetchCalls.length, 1);
    assert.match(decodeURIComponent(fetchCalls[0].url), /timeMin=2025-11-01T/);
    assert.match(decodeURIComponent(fetchCalls[0].url), /timeMax=2025-12-01T/);
    assert(c.state.entries.some(x => x.id === 'cal-dashboard-shortcut-event-2025-11-06'));
    assert.equal(c.lastPreview, undefined, 'Done should not require a second preview confirmation');
    assert.equal(alerts.length, 0, 'Dashboard shortcut reports through the dashboard status line');
    assert.equal(dashboardDoneButton.disabled, false);
    assert.equal(dashboardDoneButton.textContent, 'Done');
    assert.match(dashboardStatus.textContent, /Calendar imported for 2025-11/);
  });

  await check('Dashboard imports only the configured OT payout source month as OT while preserving historical duty, leave and manual entries', async () => {
    const sourceOtId = 'cal-dashboard-history-ot-2026-11-05';
    const original = [
      { id: sourceOtId, date: '2026-11-05', type: 'ot', hours: 1, note: 'old Calendar OT' },
      { id: 'cal-history-nov-duty-2026-11-10', date: '2026-11-10', type: 'duty', hours: 0, note: 'existing Calendar duty' },
      { id: 'manual-nov-leave', date: '2026-11-12', type: 'cas', hours: 0, note: 'manual November leave' },
      { id: 'manual-nov-ot', date: '2026-11-20', type: 'ot', hours: 4, note: 'manual November OT' },
      { id: 'cal-unselected-dec-duty-2026-12-03', date: '2026-12-03', type: 'duty', hours: 0, note: 'unselected December duty' },
      { id: 'cal-old-january-duty-2027-01-02', date: '2027-01-02', type: 'duty', hours: 0, note: 'old January Calendar record' }
    ];
    const pages = [{ items: [
      { id: 'dashboard-history-ot', summary: 'OT 2.5 hours', start: { dateTime: '2026-11-05T18:00:00+05:30' } },
      { id: 'dashboard-history-duty', summary: 'Duty roster', start: { date: '2026-11-10' }, end: { date: '2026-11-11' } },
      { id: 'dashboard-current-duty', summary: 'Duty roster', start: { date: '2027-01-05' }, end: { date: '2027-01-06' } }
    ] }];
    const { context: c, fetchCalls, dashboardDoneButton, dashboardStatus, alerts } = createContext(pages, original);
    c.month = () => '2027-01';
    c.state.settings.otDelay = 2;
    const result = await c.importDashboardCalendar();
    assert.equal(result, true);
    assert.equal(fetchCalls.length, 1, 'selected salary month and OT source month use one Calendar range request');
    const request=decodeURIComponent(fetchCalls[0].url);
    assert.match(request,/timeMin=2026-11-01T/);
    assert.match(request,/timeMax=2027-02-01T/);
    const entries=c.state.entries;
    assert(entries.some(x=>x.id===sourceOtId&&x.hours===2.5),'existing November Calendar OT is refreshed');
    assert(entries.some(x=>x.id==='cal-dashboard-current-duty-2027-01-05'),'all selected January Calendar records are imported');
    assert(entries.some(x=>x.id==='cal-history-nov-duty-2026-11-10'),'historical Calendar duty remains unchanged');
    assert(!entries.some(x=>x.id==='cal-dashboard-history-duty-2026-11-10'),'new historical duty events are not imported');
    assert(entries.some(x=>x.id==='manual-nov-leave'),'manual historical leave is preserved');
    assert(entries.some(x=>x.id==='manual-nov-ot'),'manual historical OT is preserved');
    assert(entries.some(x=>x.id==='cal-unselected-dec-duty-2026-12-03'),'other unselected months are preserved');
    assert(!entries.some(x=>x.id==='cal-old-january-duty-2027-01-02'),'stale Calendar entries in the selected salary month are refreshed');
    assert.equal(entries.filter(x=>x.id===sourceOtId).length,1,'historical OT stable IDs do not duplicate');
    assert.equal(c.lastPreview,undefined,'Dashboard auto-import must not require a second confirmation prompt');
    assert.equal(alerts.length,0);
    assert.match(dashboardStatus.textContent,/OT history checked for 2026-11/);
    assert.equal(dashboardDoneButton.disabled,false);
  });

  await check('Calendar import replaces only imported records in selected month and preserves manual/other-month records', async () => {
    const initial = [
      { id: 'cal-old-2026-01-05', date: '2026-01-05', type: 'duty', hours: 0, note: 'old import' },
      { id: 'manual-1', date: '2026-01-06', type: 'cas', hours: 0, note: 'manual record' },
      { id: 'cal-prev-2025-12-31', date: '2025-12-31', type: 'duty', hours: 0, note: 'previous month' },
    ];
    const pages = [{ items: [
      { id: 'event-multi', summary: 'Duty roster', start: { date: '2025-12-31' }, end: { date: '2026-01-03' } },
      { id: 'event-ot', summary: 'OT 3.5 hours', start: { dateTime: '2026-01-10T08:00:00+05:30' } },
      { id: 'event-ignore', summary: 'Personal reminder', start: { date: '2026-01-11' }, end: { date: '2026-01-12' } },
      { id: 'event-invalid-ot', summary: 'OT duty', start: { date: '2026-01-12' }, end: { date: '2026-01-13' } },
      { id: 'event-description-med', summary: 'Roster update', description: 'Medical leave approved', start: { date: '2026-01-13' }, end: { date: '2026-01-14' } },
      { id: 'event-cancelled', summary: 'Casual leave', status: 'cancelled', start: { date: '2026-01-14' }, end: { date: '2026-01-15' } },
    ] }];
    const { context: c, alerts } = createContext(pages, initial);
    await c.importCalendar(false);
    const entries = c.state.entries;
    assert(entries.some(x => x.id === 'manual-1'), 'manual record preserved');
    assert(entries.some(x => x.id === 'cal-prev-2025-12-31'), 'previous-month import preserved');
    assert(!entries.some(x => x.id === 'cal-old-2026-01-05'), 'old selected-month import replaced');
    assert.deepEqual(entries.filter(x => x.id.startsWith('cal-event-multi-')).map(x => x.date).sort(), ['2026-01-01', '2026-01-02']);
    assert.equal(entries.find(x => x.id === 'cal-event-ot-2026-01-10').hours, 3.5);
    assert(!entries.some(x => x.id.includes('event-ignore') || x.id.includes('event-invalid-ot') || x.id.includes('event-cancelled')));
    assert(entries.some(x => x.id === 'cal-event-description-med-2026-01-13' && x.type === 'med'), 'description-only supported event is imported');
    assert.equal(c.localStorage.getItem('salaryProCalendarLastSync'), '2026-12-02');
    assert(alerts.some(x => x.includes('entries imported')));
    assert.match(c.lastPreview, /Google Calendar preview/);
    assert.match(c.lastPreview, /Import these entries now/);
    assert.match(c.calendarStatus.textContent, /Calendar synced successfully/);
  });

  await check('cancelled Calendar preview leaves saved records unchanged', async () => {
    const original = [{ id: 'manual-keep', date: '2026-01-02', type: 'cas', hours: 0, note: 'keep me' }];
    const { context: c, calendarStatus } = createContext([{ items: [{ id: 'cancel-preview', summary: 'Duty roster', start: { date: '2026-01-08' }, end: { date: '2026-01-09' } }] }], original);
    c.confirm = () => false;
    const result = await c.importCalendar(false);
    assert.equal(result, false);
    assert.deepEqual(JSON.parse(JSON.stringify(c.state.entries)), original);
    assert.match(calendarStatus.textContent, /preview cancelled/);
  });

  await check('duplicate Calendar event IDs are collapsed before saving', async () => {
    const repeated = { id: 'duplicate-api-event', summary: 'Casual leave', start: { date: '2026-01-08' }, end: { date: '2026-01-09' } };
    const { context: c } = createContext([{ items: [repeated, repeated] }], []);
    await c.importCalendar(false);
    assert.equal(c.state.entries.filter(x => x.id === 'cal-duplicate-api-event-2026-01-08').length, 1);
  });

  await check('repeated import creates stable IDs instead of duplicate Calendar entries', async () => {
    const pages = [{ items: [{ id: 'repeat', summary: 'Casual leave', start: { date: '2026-01-08' }, end: { date: '2026-01-09' } }] }];
    const { context: c } = createContext(pages, []);
    await c.importCalendar(true);
    await c.importCalendar(true);
    assert.equal(c.state.entries.filter(x => x.id === 'cal-repeat-2026-01-08').length, 1);
  });

  await check('native Calendar import explains how to connect before importing', async () => {
    const original = [{ id: 'manual-keep', date: '2026-01-02', type: 'cas', hours: 0, note: 'keep me' }];
    const { context: c, alerts, calendarStatus } = createContext([{ items: [] }], original);
    c.isNativeCapacitor = () => true;
    await c.importCalendar(false);
    assert.deepEqual(JSON.parse(JSON.stringify(c.state.entries)), original);
    assert.match(calendarStatus.textContent, /Connect Google Calendar first/);
    assert(alerts.some(x => x.includes('Connect Google Calendar first')));
  });

  await check('native Calendar import obtains a device token and calls Google Calendar directly', async () => {
    const pages = [{ items: [
      { id: 'native-duty', summary: 'Duty roster', start: { date: '2026-01-05' }, end: { date: '2026-01-06' } },
      { id: 'native-ot', summary: 'OT 2.5 hours', start: { dateTime: '2026-01-07T08:00:00+05:30' } }
    ] }];
    const { context: c, cloudCalls, calendarStatus, fetchCalls, getPage } = createContext(pages, []);
    c.isNativeCapacitor = () => true;
    c.localStorage.setItem('salaryProNativeCalendarConnected', '1');
    c.localStorage.setItem('salaryProCalendarUserUid', 'test-user');
    c.acquireCalendarAccessToken = async () => { throw new Error('Native flow must use the Android authorization bridge.'); };
    await c.importCalendar(false);
    assert.equal(cloudCalls.length, 0, 'Native Calendar must not call Firebase Functions');
    assert.equal(getPage(), 1, 'Native Calendar must call Google Calendar API directly');
    assert.match(fetchCalls[0].url, /calendar\/v3\/calendars\/primary\/events/);
    assert.equal(fetchCalls[0].options.headers.Authorization, 'Bearer native-mock-token');
    assert(c.state.entries.some(x => x.id === 'cal-native-duty-2026-01-05'));
    assert(c.state.entries.some(x => x.id === 'cal-native-ot-2026-01-07' && x.hours === 2.5));
    assert.match(calendarStatus.textContent, /Calendar synced successfully/);
  });

  await check('silent native Calendar sync avoids a consent prompt when renewed permission is required', async () => {
    const original = [{ id: 'manual-stay', date: '2026-01-02', type: 'cas', hours: 0, note: 'keep me' }];
    const { context: c, fetchCalls, calendarStatus } = createContext([{ items: [] }], original);
    c.isNativeCapacitor = () => true;
    c.localStorage.setItem('salaryProNativeCalendarConnected', '1');
    c.localStorage.setItem('salaryProCalendarUserUid', 'test-user');
    let prompts = 0;
    c.window.SalaryProCalendarAuthorization.getCalendarAccessToken = async () => ({ authorized: false, requiresConsent: true });
    c.window.SalaryProCalendarAuthorization.authorizeCalendar = async () => { prompts++; return { accessToken: 'unexpected-token' }; };
    await c.importCalendar(true);
    assert.equal(prompts, 0, 'Automatic sync must never launch a consent prompt');
    assert.equal(fetchCalls.length, 0, 'Calendar API must not be called without permission');
    assert.deepEqual(JSON.parse(JSON.stringify(c.state.entries)), original);
    assert.match(calendarStatus.textContent, /permission needs approval/);
  });

  await check('historical import fetches selected months once, imports Sinhala events, refreshes duplicates and preserves manual/unselected entries', async () => {
    const original = [
      { id: 'cal-old-2025-11-04', date: '2025-11-04', type: 'duty', hours: 0, note: 'old import' },
      { id: 'cal-history-jan-med-2026-01-12', date: '2026-01-12', type: 'med', hours: 0, note: 'old medical import' },
      { id: 'cal-unselected-2025-12-06', date: '2025-12-06', type: 'duty', hours: 0, note: 'unselected month' },
      { id: 'manual-2026-01-20', date: '2026-01-20', type: 'cas', hours: 0, note: 'manual record' }
    ];
    const pages = [{ items: [
      { id: 'history-nov-duty', summary: 'Duty roster', start: { date: '2025-11-03' }, end: { date: '2025-11-06' } },
      { id: 'history-jan-med', summary: 'වෛද්‍ය නිවාඩු', start: { date: '2026-01-12' }, end: { date: '2026-01-13' } },
      { id: 'history-jan-ot', summary: 'අතිකාල පැය 3.5', start: { dateTime: '2026-01-16T08:00:00+05:30' } },
      { id: 'history-unsupported', summary: 'Personal reminder', start: { date: '2026-01-18' }, end: { date: '2026-01-19' } },
      { id: 'history-gap-month', summary: 'Duty roster', start: { date: '2025-12-06' }, end: { date: '2025-12-07' } }
    ] }];
    const { context: c, cloudCalls, fetchCalls } = createContext(pages, original);
    const result = await c.importCalendarMonths(['2026-01', '2025-11'], false);
    assert.equal(result.success, true);
    assert.equal(result.monthCount, 2);
    assert.equal(result.supportedEvents, 3);
    assert.equal(result.eventsFound, 4);
    assert.equal(result.skippedEvents, 1);
    assert.equal(result.updatedEntries, 1);
    assert(result.newEntries >= 3);
    assert.equal(cloudCalls.length, 0, 'Calendar history import must not call Firebase Functions');
    assert.equal(fetchCalls.length, 1, 'Selected months should be fetched in a single date-range request');
    assert.match(fetchCalls[0].url, /timeMin=/);
    assert.match(fetchCalls[0].url, /timeMax=/);
    assert.equal(fetchCalls[0].options.headers.Authorization, 'Bearer mock-token');
    assert(c.state.entries.some(x => x.id === 'cal-unselected-2025-12-06'), 'Records in unselected months are preserved');
    assert(c.state.entries.some(x => x.id === 'manual-2026-01-20'), 'Manual entries are preserved');
    assert(!c.state.entries.some(x => x.id === 'cal-old-2025-11-04'), 'Stale selected-month imports are refreshed');
    assert(c.state.entries.some(x => x.id === 'cal-history-jan-med-2026-01-12' && x.type === 'med'), 'Sinhala medical event is imported');
    assert(c.state.entries.some(x => x.id === 'cal-history-jan-ot-2026-01-16' && x.hours === 3.5), 'Sinhala OT hours are extracted');
    assert.equal(c.localStorage.getItem('salaryProCalendarHistoryLastSync'), '2026-12-02');
  });

  await check('unsupported-only historical ranges do not delete previously imported records', async () => {
    const original = [{ id: 'cal-existing-2025-11-02', date: '2025-11-02', type: 'duty', hours: 0, note: 'keep old import' }];
    const events = [{ id: 'new-personal', summary: 'Personal reminder', start: { date: '2025-11-03' }, end: { date: '2025-11-04' } }];
    const { context: c } = createContext([{ items: events }], original);
    const result = await c.importCalendarMonths(['2025-11'], false);
    assert.equal(result.success, false);
    assert.equal(result.unchanged, true);
    assert.deepEqual(JSON.parse(JSON.stringify(c.state.entries)), original);
  });

  await check('rolling month list includes the anchor month and previous 11 months', async () => {
    const { context: c } = createContext([{ items: [] }], []);
    assert.deepEqual(JSON.parse(JSON.stringify(c.calendarRecentMonths('2026-01', 12))), [
      '2025-02','2025-03','2025-04','2025-05','2025-06','2025-07',
      '2025-08','2025-09','2025-10','2025-11','2025-12','2026-01'
    ]);
  });

  await check('historical and current-month imports cannot overlap and race saved records', async () => {
    const { context: c } = createContext([{ items: [] }], []);
    let finishFetch;
    c.fetch = () => new Promise(resolve => {
      finishFetch = () => resolve({ status: 200, ok: true, json: async () => ({ items: [] }) });
    });
    const first = c.importCalendarMonths(['2026-01'], true);
    const second = await c.importCalendar(true);
    assert.equal(second, false, 'current-month import must be rejected while history import is in progress');
    assert.equal(c.calendarStatus.textContent, 'A Calendar import is already running. Please wait for it to finish.');
    finishFetch();
    const result = await first;
    assert.equal(result.success, true);
  });

  await check('pagination limit failure leaves saved entries unchanged', async () => {
    const original = [{ id: 'manual-stay', date: '2026-01-02', type: 'cas', hours: 0, note: 'keep me' }];
    const pages = Array.from({ length: 10 }, (_, i) => ({ items: [], nextPageToken: 'page-' + (i + 1) }));
    const { context: c, alerts, getPage } = createContext(pages, original);
    await c.importCalendar(false);
    assert.deepEqual(JSON.parse(JSON.stringify(c.state.entries)), original);
    assert.equal(getPage(), 10);
    assert(alerts.some(x => x.includes('more than 25,000')));
  });

  process.stdout.write('\\n' + passed + ' Calendar import integration tests passed.\\n');
})().catch(error => { console.error(error); process.exitCode = 1; });
