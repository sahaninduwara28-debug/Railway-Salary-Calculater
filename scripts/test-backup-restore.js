#!/usr/bin/env node
/**
 * Backup validation tests execute the production normalizeState() function.
 * No user data, browser storage, Firebase or network is accessed.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const start = html.indexOf('const DEFAULTS=');
const end = html.indexOf("let startupDataError='';", start);
if (start < 0 || end < 0) throw new Error('Could not locate production backup validation code');
const source = html.slice(start, end) + '\nglobalThis.__normalizeState = normalizeState;';
const context = {};
vm.createContext(context);
vm.runInContext(source, context);
const normalizeState = context.__normalizeState;

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  process.stdout.write('PASS ' + name + '\\n');
}
function rejects(fn, pattern) {
  assert.throws(fn, pattern);
}

check('valid backup entries and default settings normalize', () => {
  const result = normalizeState({ entries: [
    { id: 'entry-1', date: '2026-01-02', type: 'duty', hours: 0, note: 'Duty' },
    { id: 'entry-2', date: '2026-01-03', type: 'ot', hours: 2.5, note: 'OT' }
  ] }, { requireEntries: true });
  assert.equal(result.entries.length, 2);
  assert.equal(result.entries[1].hours, 2.5);
  assert.equal(result.settings.basic, 50000);
  assert.equal(result.settings.epfPct, 8);
  assert.equal(result.settings.paydayDay, 25);
});

check('missing entries array is rejected for restore', () => {
  rejects(() => normalizeState({ history: [] }, { requireEntries: true }), /missing the entries array/);
});

check('invalid calendar date is rejected', () => {
  rejects(() => normalizeState({ entries: [{ date: '2026-02-30', type: 'duty' }] }, { requireEntries: true }), /invalid attendance entry/);
});

check('unknown attendance type is rejected', () => {
  rejects(() => normalizeState({ entries: [{ date: '2026-02-01', type: 'holiday' }] }, { requireEntries: true }), /invalid attendance entry/);
});

check('zero or invalid OT hours are rejected', () => {
  rejects(() => normalizeState({ entries: [{ date: '2026-02-01', type: 'ot', hours: 0 }] }, { requireEntries: true }), /invalid OT hours/);
});

check('duplicate and malformed IDs are made unique', () => {
  const result = normalizeState({ entries: [
    { id: 'same', date: '2026-02-01', type: 'duty' },
    { id: 'same', date: '2026-02-02', type: 'duty' },
    { id: 'bad id', date: '2026-02-03', type: 'duty' }
  ] }, { requireEntries: true });
  const ids = result.entries.map(x => x.id);
  assert.equal(new Set(ids).size, 3);
  assert(ids.every(x => /^[A-Za-z0-9_-]{1,80}$/.test(x)));
});

check('settings are bounded to safe numeric ranges', () => {
  const result = normalizeState({ entries: [], settings: { epfPct: 150, otDelay: 99, basic: -10 } });
  assert.equal(result.settings.epfPct, 100);
  assert.equal(result.settings.otDelay, 24);
  assert.equal(result.settings.basic, 0);
});

check('expected payday is kept within days 1 to 31', () => {
  const result = normalizeState({ entries: [], settings: { paydayDay: 99 } });
  assert.equal(result.settings.paydayDay, 31);
});
check('invalid salary snapshot month is rejected', () => {
  rejects(() => normalizeState({ entries: [], history: [{ month: '2026-13' }] }), /invalid salary snapshot/);
});

check('invalid history structure is rejected', () => {
  rejects(() => normalizeState({ entries: [], history: {} }), /history must be an array/);
});

check('invalid paysheets structure is rejected', () => {
  rejects(() => normalizeState({ entries: [], paysheets: {} }), /paysheets section is invalid/);
});

check('profile and paysheet sections are normalized safely', () => {
  const result = normalizeState({
    entries: [],
    profile: { name: 'Test User', email: 'test@example.com', photo: 'not-a-data-image' },
    paysheets: [{ month: '2026-02', name: 'valid' }, { month: 'bad' }]
  });
  assert.equal(result.profile.name, 'Test User');
  assert.equal(result.profile.photo, undefined);
  assert.equal(result.paysheets.length, 1);
});

process.stdout.write('\\n' + passed + ' backup validation tests passed.\\n');
