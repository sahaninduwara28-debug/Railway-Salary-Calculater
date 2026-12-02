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

function createContext(pages, initialEntries) {
  const store = new Map();
  const alerts = [];
  let page = 0, preview = null;
  const context = {
    CAL_KW: undefined,
    auth: {},
    user: { uid: 'test-user' },
    calToken: null,
    state: { entries: initialEntries.map(x => ({ ...x })) },
    localStorage: {
      getItem: key => store.has(key) ? store.get(key) : null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: key => store.delete(key),
    },
    document: { getElementById: () => null },
    isNativeCapacitor: () => false,
    acquireCalendarAccessToken: async () => { context.calToken = 'mock-token'; },
    month: () => '2026-01',
    validDateString: value => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const d = new Date(value + 'T00:00:00Z');
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
    },
    fetch: async () => {
      const item = pages[Math.min(page++, pages.length - 1)];
      return { status: item.status || 200, ok: (item.status || 200) >= 200 && (item.status || 200) < 300,
        json: async () => ({ items: item.items || [], nextPageToken: item.nextPageToken }) };
    },
    persist: () => true,
    persistAndConfirm: async () => true,
    render: () => {},
    localDateString: date => date
      ? [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-')
      : '2026-12-02',
    alert: message => alerts.push(String(message)),
    console: { warn: () => {}, error: () => {} },
    encodeURIComponent,
    Date,
    Math,
    String,
    Number,
    RegExp,
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  context.showCalendarImportPreview = (month, entries) => { preview = { month, entries }; };
  return {
    context, alerts, store, getPage: () => page, getPreview: () => preview,
    commitPreview: () => context.commitCalendarImport(preview)
  };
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
    ] }];
    const { context: c, alerts, getPreview, commitPreview } = createContext(pages, initial);
    await c.importCalendar(false);
    assert.equal(c.state.entries.length, initial.length, 'manual import only opens a preview');
    assert.equal(getPreview().month, '2026-01');
    await commitPreview();
    const entries = c.state.entries;
    assert(entries.some(x => x.id === 'manual-1'), 'manual record preserved');
    assert(entries.some(x => x.id === 'cal-prev-2025-12-31'), 'previous-month import preserved');
    assert(!entries.some(x => x.id === 'cal-old-2026-01-05'), 'old selected-month import replaced');
    assert.deepEqual(entries.filter(x => x.id.startsWith('cal-event-multi-')).map(x => x.date).sort(), ['2026-01-01', '2026-01-02']);
    assert.equal(entries.find(x => x.id === 'cal-event-ot-2026-01-10').hours, 3.5);
    assert(!entries.some(x => x.id.includes('event-ignore') || x.id.includes('event-invalid-ot')));
    assert.equal(c.localStorage.getItem('salaryProCalendarLastSync'), '2026-12-02');
    assert.equal(getPreview().entries.length, 3, 'preview included the supported duty days and OT record');
    assert.equal(alerts.length, 0, 'preview does not claim that records were saved before confirmation');
  });

  await check('event type mapping checks both title and description and supports Sinhala keywords', async () => {
    const { context: c } = createContext([{ items: [] }], []);
    assert.equal(c.calType('Monthly roster', 'Overtime 2.5 hours'), 'ot');
    assert.equal(c.calType('Duty roster', 'වෛද්‍ය නිවාඩු'), 'med');
    assert.equal(c.calType('සතිපතා රාජකාරි', 'අනියම් නිවාඩු'), 'cas');
    assert.equal(c.calType('Half day leave', ''), 'half');
    assert.equal(c.calType('Short leave', ''), 'short');
  });

  await check('timed event dates are converted to the device local calendar date', async () => {
    const { context: c } = createContext([{ items: [] }], []);
    const timestamp = '2026-01-10T23:30:00-03:00';
    const expectedLocalDay = c.localDateString(new Date(timestamp));
    const days = c.calendarEventDates({ start: { dateTime: timestamp } }, expectedLocalDay.slice(0,7));
    assert.deepEqual(JSON.parse(JSON.stringify(days)), [expectedLocalDay]);
  });

  await check('repeated import creates stable IDs instead of duplicate Calendar entries', async () => {
    const pages = [{ items: [{ id: 'repeat', summary: 'Casual leave', start: { date: '2026-01-08' }, end: { date: '2026-01-09' } }] }];
    const { context: c } = createContext(pages, []);
    await c.importCalendar(true);
    await c.importCalendar(true);
    assert.equal(c.state.entries.filter(x => x.id === 'cal-repeat-2026-01-08').length, 1);
  });

  await check('failed durable save rolls back imported entries without deleting existing records', async () => {
    const original = [
      { id: 'cal-old-2026-01-05', date: '2026-01-05', type: 'duty', hours: 0, note: 'old imported' },
      { id: 'manual-stay', date: '2026-01-06', type: 'cas', hours: 0, note: 'manual' }
    ];
    const pages = [{ items: [{ id: 'new-duty', summary: 'Duty roster', start: { date: '2026-01-08' }, end: { date: '2026-01-09' } }] }];
    const { context: c, getPreview, commitPreview } = createContext(pages, original);
    await c.importCalendar(false);
    c.persistAndConfirm = async () => false;
    await assert.rejects(() => commitPreview(), /could not be durably saved|Calendar import was not saved/i);
    assert.deepEqual(JSON.parse(JSON.stringify(c.state.entries)), original);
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
