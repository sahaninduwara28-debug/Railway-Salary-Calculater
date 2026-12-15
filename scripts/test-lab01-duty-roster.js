const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const store = new Map();
const sandbox = {
  window: {},
  localStorage: {
    getItem: key => store.has(key) ? store.get(key) : null,
    setItem: (key, value) => store.set(key, String(value))
  },
  Date, Math, Number, String, JSON, Error
};
vm.runInNewContext(fs.readFileSync('www/lab01-duty-roster-engine.js', 'utf8'), sandbox);
const api = sandbox.window.SalaryProLab01;
assert.ok(api, 'Lab 01 engine must expose SalaryProLab01');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('PASS ' + name); }
  catch (error) { console.error('FAIL ' + name + ': ' + error.message); process.exitCode = 1; }
}
const row = (overrides = {}) => ({
  id: 'a', date: '2026-12-15', start: '08:00', end: '16:00',
  breakMinutes: 30, breakStart: '', type: 'active', ...overrides
});

test('valid standard shift', () => assert.equal(api.interval(row()).netMinutes, 450));
test('overnight shift', () => assert.equal(api.interval(row({start:'22:00',end:'06:00',breakMinutes:0})).netMinutes, 480));
test('reject invalid calendar date', () => assert.throws(() => api.interval(row({date:'2026-02-30'}))));
test('accept leap day', () => assert.equal(api.interval(row({date:'2024-02-29'})).netMinutes, 450));
test('reject invalid time', () => assert.throws(() => api.interval(row({start:'25:00'}))));
test('reject excessive break', () => assert.throws(() => api.interval(row({breakMinutes:481}))));
test('reject overlapping duty', () => assert.throws(() => api.validate([row()], row({id:'b',start:'15:00',end:'18:00'}))));
test('allow adjacent shifts', () => assert.doesNotThrow(() => api.validate([row()], row({id:'b',start:'16:00',end:'18:00',breakMinutes:0}))));
test('split overnight shift by local calendar date', () => {
  const parts = api.splitByDay(row({date:'2026-12-15',start:'22:00',end:'06:00',breakMinutes:0}));
  assert.equal(parts.length, 2);
  assert.equal(JSON.stringify(parts.map(p => p.minutes)), JSON.stringify([120, 360]));
});
test('explicit overnight break is deducted in correct interval', () => {
  const parts = api.splitByDay(row({date:'2026-12-15',start:'22:00',end:'06:00',breakMinutes:30,breakStart:'02:00'}));
  assert.equal(JSON.stringify(parts.map(p => p.minutes)), JSON.stringify([120, 330]));
});
test('local storage persistence', () => {
  api.save([row()]);
  assert.equal(api.load().length, 1);
  assert.equal(api.load()[0].date, '2026-12-15');
});
if (passed !== 11) process.exitCode = 1;
console.log(passed + '/11 Lab 01 engine tests passed.');
