'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const htmlPath = path.join(__dirname, '..', 'www', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const startMarker = '/* AUTO_OT_TIME_ENGINE_START */';
const endMarker = '/* AUTO_OT_TIME_ENGINE_END */';
const start = html.indexOf(startMarker);
const end = html.indexOf(endMarker, start + startMarker.length);
assert.ok(start >= 0 && end > start, 'automatic OT engine markers must exist in www/index.html');

const engineSource = html.slice(start, end + endMarker.length);
const sandbox = { window: {} };
const engineVmSource = [
  `function validTimeString(v){return typeof v==='string'&&/^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(v)}`,
  engineSource,
  'window.SalaryProAutomaticOT'
].join('\n');
vm.runInNewContext(engineVmSource, sandbox, { filename: 'automatic-ot-engine.vm.js' });
const engine = sandbox.window.SalaryProAutomaticOT;
assert.ok(engine && typeof engine.calculate === 'function', 'automatic OT calculate() must be exported');

const basic = 50630;
const basicHourly = basic / 240;
const normalWeekday = engine.calculate({
  date: '2026-12-01', // Tuesday
  startTime: '16:30',
  endTime: '07:00',
  basicSalary: basic
});
assert.equal(normalWeekday.totalHours, 14.5);
assert.equal(normalWeekday.ot125Hours, 5.5);
assert.equal(normalWeekday.ot150Hours, 9);
assert.ok(Math.abs(normalWeekday.baseHourlyRate - basicHourly) < 1e-10);
assert.ok(Math.abs(normalWeekday.ot125Rate - basicHourly * 1.25) < 1e-10);
assert.ok(Math.abs(normalWeekday.ot150Rate - basicHourly * 1.5) < 1e-10);
assert.ok(Math.abs(normalWeekday.totalPay - (5.5 * basicHourly * 1.25 + 9 * basicHourly * 1.5)) < 1e-8);

const customDivisor = engine.calculate({
  date: '2026-12-01',
  startTime: '16:30',
  endTime: '07:00',
  basicSalary: basic,
  divisor: 200
});
assert.equal(customDivisor.divisor, 200);
assert.equal(engine.calculate({date:'2026-12-01',startTime:'16:30',endTime:'07:00',basicSalary:basic}).divisor, 240);
assert.ok(Math.abs(customDivisor.baseHourlyRate - basic / 200) < 1e-10);
assert.ok(Math.abs(customDivisor.ot125Rate - (basic / 200) * 1.25) < 1e-10);
assert.ok(Math.abs(customDivisor.ot150Rate - (basic / 200) * 1.5) < 1e-10);
assert.ok(Math.abs(customDivisor.totalPay - (5.5 * (basic / 200) * 1.25 + 9 * (basic / 200) * 1.5)) < 1e-8);

assert.throws(
  () => engine.calculate({date:'2026-12-01',startTime:'16:30',endTime:'07:00',basicSalary:basic,divisor:0}),
  /divisor must be a whole number/
);

const fridayToSaturday = engine.calculate({
  date: '2026-12-04', // Friday
  startTime: '16:30',
  endTime: '16:30',
  basicSalary: basic
});
assert.equal(fridayToSaturday.totalHours, 24);
assert.equal(fridayToSaturday.ot125Hours, 4.5);
assert.equal(fridayToSaturday.ot150Hours, 19.5);

const fridayNightSpecial = engine.calculate({
  date: '2026-12-04',
  startTime: '21:00',
  endTime: '16:30',
  basicSalary: basic
});
assert.equal(fridayNightSpecial.totalHours, 19.5);
assert.equal(fridayNightSpecial.ot125Hours, 0);
assert.equal(fridayNightSpecial.ot150Hours, 19.5);

const overnight = engine.calculate({
  date: '2026-12-01',
  startTime: '21:00',
  endTime: '06:00',
  basicSalary: basic
});
assert.equal(overnight.totalHours, 9);
assert.equal(overnight.ot150Hours, 9);

assert.throws(
  () => engine.calculate({date:'2026-12-05',startTime:'16:30',endTime:'18:00',basicSalary:basic}),
  /outside the supplied Railway OT time rules/,
  'unspecified Saturday periods must not be silently assigned a rate'
);
assert.throws(
  () => engine.calculate({date:'2026-12-01',startTime:'16:30',endTime:'07:00',basicSalary:0}),
  /valid Basic Salary/
);
assert.throws(
  () => engine.calculate({date:'2026-12-01',startTime:'25:00',endTime:'07:00',basicSalary:basic}),
  /valid OT start and end times/
);

console.log('Automatic OT time rules: all tests passed.');
