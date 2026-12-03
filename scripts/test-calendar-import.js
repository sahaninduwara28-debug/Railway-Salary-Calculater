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
assert.match(settingsMarkup, /id="calendarConnectionStatus"/, 'Calendar status must be visible in Settings');
assert.doesNotMatch(syncMarkup, /id="calendarConnectionStatus"/, 'Sync Center must not contain a duplicate Calendar card');
assert.match(html, /function renderCalendarSettings\(/, 'Account-aware Calendar status renderer must exist');
assert.match(html, /renderCalendarSettings\(\)/, 'Settings tab must refresh Calendar connection status');

assert.match(html, /window\.SalaryProCalendarAuthorization/, 'Android Calendar must use the on-device authorization bridge');
assert.match(html, /getCalendarAccessToken/, 'Silent Calendar sync must use non-interactive authorization');
assert.match(html, /calendar\.events\.readonly/, 'Calendar must request the narrow read-only events scope');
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
assert.match(html, /SALLY_GEMINI_PRIMARY_TIMEOUT_MS=10000/, 'Primary Sally Cloud AI request must have a bounded wait');
assert.match(html, /SALLY_GEMINI_FALLBACK_TIMEOUT_MS=8000/, 'Sally fallback request must have a bounded wait');
assert.match(html, /generateContent\(prompt,\{signal:controller\.signal\}\)/, 'Sally Cloud AI requests must support cancellation');
assert.match(html, /sallyRequestController\.abort\(\)/, 'Clearing Sally conversation must abort an in-flight Gemini request');
assert.match(html, /code==='functions\/internal'/, 'Calendar internal errors must display a diagnostic guidance message');

function createContext(pages, initialEntries) {
  const store = new Map();
  const alerts = [];
  const calendarStatus = { textContent: 'Calendar not connected.' };
  const cloudCalls = [];
  const fetchCalls = [];
  let page = 0;
  const context = {
    CAL_KW: undefined,
    document: { getElementById: id => id === 'calendarConnectionStatus' ? calendarStatus : null },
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
    state: { entries: initialEntries.map(x => ({ ...x })) },
    localStorage: {
      getItem: key => store.has(key) ? store.get(key) : null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: key => store.delete(key),
    },
    isNativeCapacitor: () => false,
    acquireCalendarAccessToken: async () => { context.calToken = 'mock-token'; },
    month: () => '2026-01',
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
  vm.createContext(context);
  vm.runInContext(source, context);
  return { context, alerts, store, calendarStatus, cloudCalls, fetchCalls, getPage: () => page };
}

async function test(name, fn) {
  await fn();
  process.stdout.write('PASS ' + name + '\\n');
}

(async () => {
  let passed = 0;
  async function check(name, fn) { await test(name, fn); passed++; }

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

  await check('pagination limit failure leaves saved entries unchanged', async () => {
    const original = [{ id: 'manual-stay', date: '2026-01-02', type: 'cas', hours: 0, note: 'keep me' }];
    const pages = Array.from({ length: 20 }, (_, i) => ({ items: [], nextPageToken: 'page-' + (i + 1) }));
    const { context: c, alerts, getPage } = createContext(pages, original);
    await c.importCalendar(false);
    assert.deepEqual(JSON.parse(JSON.stringify(c.state.entries)), original);
    assert.equal(getPage(), 20);
    assert(alerts.some(x => x.includes('more than 5,000')));
  });

  process.stdout.write('\\n' + passed + ' Calendar import integration tests passed.\\n');
})().catch(error => { console.error(error); process.exitCode = 1; });
