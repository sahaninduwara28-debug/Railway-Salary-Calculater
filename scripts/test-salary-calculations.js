#!/usr/bin/env node
/**
 * Regression tests for the production salary formulas in www/index.html.
 * The functions are extracted directly from the app so the tests cannot silently
 * drift into testing a separately copied implementation.
 */
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(require('node:path').join(__dirname, '..', 'www', 'index.html'), 'utf8');

function extractBetween(startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker, start);
  if (start < 0 || end < 0 || end <= start) {
    throw new Error('Could not locate production code markers: ' + startMarker + ' / ' + endMarker);
  }
  return html.slice(start, end);
}

const calculationSource = extractBetween('function annualLeaveUsage(m)', 'function render(){');
const snapshotSource = extractBetween('async function saveMonth(){', 'function payoutMonthFor(m)');
const calendarTypeSource = extractBetween('const CAL_KW=', 'async function importCalendar(');
const sallyPrivacySource = extractBetween('function sallyCloudQuestionIsPrivate(question){', 'async function recordSallyGeminiUsage');
const payoutForecastSource = extractBetween('function pendingOTPayoutForecast(currentMonth=month()){', 'function renderSmartInsights(c=calc()){');
const payoutMonthSource = extractBetween('function payoutMonthFor(m){', 'function renderOTLedger(currentCalc=null){');
const payoutHelpersSource = extractBetween('function monthWithOffset(m,offset)', 'function calc(m=month()){');


function makeCalculator(entries, settings) {
  const context = {
    window: {},
    validTimeString: v => typeof v === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v),
    state: { entries: entries || [], settings: settings || {}, history: [] },
    entriesFor: (m) => (entries || []).filter((entry) => entry.date.slice(0, 7) === m),
    month: () => '2026-01',
    persistAndConfirm: async () => true,
  };
  vm.createContext(context);
  vm.runInContext(calculationSource, context);
  return context;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  process.stdout.write('PASS ' + name + '\n');
}
function close(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-8, message + ': expected ' + expected + ', got ' + actual);
}

test('EPF, employer EPF and ETF are calculated from basic salary; only employee EPF reduces net', () => {
  const c = makeCalculator([], {
    basic: 100000, cola: 10000, inc: 5000, otRate: 500, bataRate: 200,
    epfPct: 8, employerEpfPct: 12, etfPct: 3, advance: 1000,
  });
  const result = c.calc('2026-01');
  close(result.gross, 115000, 'gross salary');
  close(result.epf, 8000, 'employee EPF');
  close(result.employerEpf, 12000, 'employer EPF');
  close(result.etf, 3000, 'ETF');
  close(result.net, 106000, 'net salary');
});

test('OT hours and bata entries are included in gross pay', () => {
  const c = makeCalculator([
    { id: 'ot1', date: '2026-01-03', type: 'ot', hours: 10 },
    { id: 'ot2', date: '2026-01-04', type: 'ot', hours: -3 },
    { id: 'b1', date: '2026-01-05', type: 'bata' },
    { id: 'b2', date: '2026-01-06', type: 'bata' },
  ], { basic: 100000, otRate: 500, bataRate: 200 });
  const result = c.calc('2026-01');
  close(result.ot, 10, 'negative OT is clamped to zero');
  close(result.otPay, 5000, 'OT payment');
  close(result.bataPay, 400, 'bata payment');
  close(result.gross, 105400, 'gross including OT and bata');
});

test('half-day casual leave counts as 0.5 and annual quota excess is carried month to month', () => {
  const entries = [
    { id: 'a', date: '2026-01-02', type: 'cas' },
    { id: 'b', date: '2026-01-03', type: 'half' },
    { id: 'c', date: '2026-02-02', type: 'cas' },
    { id: 'd', date: '2026-02-03', type: 'cas' },
  ];
  const c = makeCalculator(entries, { basic: 100000, annualCasualQuota: 2, annualMedicalQuota: 24, casQ: 2 });
  const annual = c.annualLeaveUsage('2026-02');
  close(annual.casualUsed, 3.5, 'year-to-date casual usage');
  close(annual.casualExcessThisMonth, 1.5, 'excess attributable to February');
  close(annual.casualRemaining, 0, 'remaining casual balance');
  close(c.calc('2026-02').casualLeaveCut, 75000, 'casual leave deduction');
});

test('short leave free allowance and incentive tiers are applied', () => {
  const entries = [
    { id: 's1', date: '2026-01-02', type: 'short' },
    { id: 's2', date: '2026-01-03', type: 'short' },
    { id: 's3', date: '2026-01-04', type: 'short' },
  ];
  const c = makeCalculator(entries, {
    basic: 96000, inc: 5000, freeShort: 1, extraShort: 1,
    medQ: 24, tiers: '2:1000,3:2500',
  });
  const result = c.calc('2026-01');
  close(result.shortPenaltyDays, 2, 'short leave penalty days');
  close(result.leave, 2, 'leave count');
  close(result.inc, 4000, 'highest applicable incentive tier after free short-leave allowance');
  close(result.shortLeaveCut, 8000, 'short leave deduction');
});

test('monthly snapshot stores a frozen copy of calculation, entries and settings', () => {
  const entries = [{ id: 'ot1', date: '2026-01-03', type: 'ot', hours: 2 }];
  const settings = { basic: 100000, otRate: 500 };
  const c = makeCalculator(entries, settings);
  c.state.history = [];
  c.persist = () => true;
  c.renderHistory = () => {};
  c.alert = () => {};
  vm.runInContext(snapshotSource + String.fromCharCode(10) + 'saveMonth();', c);
  assert.equal(c.state.history.length, 1, 'one snapshot saved');
  const snapshot = c.state.history[0];
  assert.equal(snapshot.immutable, true);
  assert.equal(snapshot.month, '2026-01');
  close(snapshot.breakdown.otPay, 1000, 'snapshot OT payment');
  c.state.entries[0].hours = 9;
  c.state.settings.basic = 1;
  close(snapshot.entries[0].hours, 2, 'snapshot entry remains unchanged');
  close(snapshot.settings.basic, 100000, 'snapshot settings remain unchanged');
});

test('duplicate month snapshot is not overwritten', () => {
  const c = makeCalculator([], {});
  c.state.history = [{ month: '2026-01', net: 123 }];
  c.persist = () => true;
  c.renderHistory = () => {};
  c.alert = () => {};
  vm.runInContext(snapshotSource + String.fromCharCode(10) + 'saveMonth();', c);
  assert.equal(c.state.history.length, 1);
  assert.equal(c.state.history[0].net, 123);
});

test('casual leave exactly at annual quota creates no excess deduction', () => {
  const entries = [
    { id: 'c1', date: '2026-01-02', type: 'cas' },
    { id: 'c2', date: '2026-01-03', type: 'cas' },
  ];
  const c = makeCalculator(entries, { basic: 84000, annualCasualQuota: 2, annualMedicalQuota: 24 });
  const result = c.calc('2026-01');
  close(result.casualExcess, 0, 'no casual excess at quota boundary');
  close(result.casualLeaveCut, 0, 'no casual deduction at quota boundary');
  close(result.casualRemaining, 0, 'zero balance at quota boundary');
});

test('medical leave excess is charged only in the month that crosses the annual quota', () => {
  const entries = Array.from({ length: 24 }, (_, i) => ({
    id: 'm' + i, date: '2026-01-' + String((i % 28) + 1).padStart(2, '0'), type: 'med'
  }));
  entries.push({ id: 'm25', date: '2026-02-01', type: 'med' });
  const c = makeCalculator(entries, { basic: 48000, annualCasualQuota: 21, annualMedicalQuota: 24, medQ: 24 });
  close(c.annualLeaveUsage('2026-01').medicalExcessThisMonth, 0, 'January medical excess');
  close(c.annualLeaveUsage('2026-02').medicalExcessThisMonth, 1, 'February medical excess');
  close(c.calc('2026-02').medicalLeaveCut, 2000, 'one excess medical day deduction');
});

test('annual leave usage is isolated by calendar year', () => {
  const entries = [
    { id: 'old', date: '2025-12-31', type: 'cas' },
    { id: 'new', date: '2026-01-01', type: 'cas' },
  ];
  const c = makeCalculator(entries, { annualCasualQuota: 1, annualMedicalQuota: 24 });
  const usage = c.annualLeaveUsage('2026-01');
  close(usage.casualUsed, 1, '2026 casual usage excludes 2025');
  close(usage.casualExcessThisMonth, 0, 'no cross-year excess');
});

test('Google Calendar event type mapping uses the production keyword rules', () => {
  const c = {};
  vm.createContext(c);
  vm.runInContext(calendarTypeSource, c);
  assert.equal(c.calType('Duty roster', ''), 'duty');
  assert.equal(c.calType('Medical appointment', ''), 'med');
  assert.equal(c.calType('Casual leave', ''), 'cas');
  assert.equal(c.calType('Half day leave', ''), 'half');
  assert.equal(c.calType('Short leave', ''), 'short');
  assert.equal(c.calType('OT 2.5 hours', ''), 'ot');
  assert.equal(c.calType('Travel', 'Official bata duty'), 'bata');
  assert.equal(c.calType('Personal reminder', ''), null);
});

test('Sally privacy filter blocks personal payroll, attendance and secrets but allows general questions', () => {
  const c = {};
  vm.createContext(c);
  vm.runInContext(sallyPrivacySource, c);
  for (const q of [
    'What is my salary this month?',
    'Show my overtime hours',
    'My attendance for January',
    'මගේ වැටුප කීයද?',
    'මගේ නිවාඩු ශේෂය',
    'My employee ID is 123456',
    'My PIN is 1234',
    'Send this to test@example.com',
    'LKR 25000',
    'How much is my take-home pay?',
    'I received 45,000 rupees this month',
    'My bank account number is 123456789',
    '+94 771234567',
    'මගේ පඩිය කීයද?',
    'මට ලැබෙන මුදල Rs. 85,000',
    'මගේ සේවක අංකය 123456',
    'මගේ niwadu ශේෂය කියන්න',
    'My passport number is N1234567',
  ]) assert.equal(c.sallyCloudQuestionIsPrivate(q), true, 'private query blocked: ' + q);
  for (const q of [
    'Explain what compound interest means',
    'How does a transformer work?',
    'Give me tips to learn English',
    'What is photosynthesis?',
    'Explain how a three-phase transformer works',
    'How can I improve my spoken English?',
  ]) assert.equal(c.sallyCloudQuestionIsPrivate(q), false, 'general query allowed: ' + q);
});


test('Dashboard OT payout forecast counts each source month once, not once per OT entry', () => {
  const entries = [
    { date: '2027-01-02', type: 'ot', hours: 2 },
    { date: '2027-01-04', type: 'ot', hours: 3 },
    { date: '2027-01-07', type: 'ot', hours: 1 },
    { date: '2027-02-02', type: 'ot', hours: 4 },
  ];
  const context = {
    window: {},
    state: { entries, history: [], otLedger: {}, settings: { otDelay: 0, otRate: 100 } },
    month: () => '2027-01',
    validMonthString: value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value),
  };
  vm.createContext(context);
  vm.runInContext(payoutHelpersSource + '\n' + payoutMonthSource + '\n' + payoutForecastSource, context);
  const result = context.pendingOTPayoutForecast('2027-01');
  close(result.amount, 1000, 'unique-month OT payout forecast');
  assert.deepEqual(Array.from(result.months), ['2027-01', '2027-02']);
  assert.equal(result.nextMonth, '2027-01');
});
test('Dashboard OT payout forecast excludes paid source months and already-due payouts', () => {
  const entries = [
    { date: '2026-10-03', type: 'ot', hours: 1 },
    { date: '2026-11-03', type: 'ot', hours: 1 },
    { date: '2026-12-03', type: 'ot', hours: 1 },
    { date: '2026-12-04', type: 'ot', hours: 2 },
  ];
  const context = {
    window: {},
    state: { entries, history: [], otLedger: { '2026-11': { paid: true } }, settings: { otDelay: 2, otRate: 250 } },
    month: () => '2027-01',
    validMonthString: value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value),
  };
  vm.createContext(context);
  vm.runInContext(payoutHelpersSource + '\n' + payoutMonthSource + '\n' + payoutForecastSource, context);
  const result = context.pendingOTPayoutForecast('2027-01');
  close(result.amount, 750, 'only future unpaid OT payout amount');
  assert.deepEqual(Array.from(result.months), ['2027-02']);
});

test('Two-month OT delay pays October OT in December and November OT in January across year boundary', () => {
  const entries = [
    { id: 'oct', date: '2026-10-04', type: 'ot', hours: 2, otCategory: 'legacy' },
    { id: 'nov', date: '2026-11-06', type: 'ot', hours: 3, otCategory: 'ot125' },
    { id: 'jan', date: '2027-01-08', type: 'ot', hours: 1, otCategory: 'legacy' },
  ];
  const c = makeCalculator(entries, { basic: 100000, cola: 0, inc: 0, otRate: 300, ot125Rate: 400, ot150Rate: 600, otDelay: 2, epfPct: 0, advance: 0, freeShort: 2, extraShort: 0.5, tiers: '' });
  const december = c.calc('2026-12');
  assert.equal(december.otSourceMonth, '2026-10');
  close(december.ot, 2, 'December salary includes October OT hours');
  close(december.otPay, 600, 'October OT is paid in December');
  close(december.otEarnedThisMonth, 0, 'December earned OT remains separate');
  close(december.gross, 100600, 'December gross includes delayed October OT');
  const january = c.calc('2027-01');
  assert.equal(january.otSourceMonth, '2026-11');
  close(january.ot, 3, 'January salary includes November OT hours');
  close(january.otPay, 1200, 'November OT is paid in January using the OT 1.25 rate');
  close(january.otEarnedThisMonth, 1, 'January earned OT is not substituted for November payout');
  close(january.otEarnedThisMonthPay, 300, 'January-earned OT is separately tracked');
  close(january.gross, 101200, 'January gross includes November OT payout');
});

test('Delayed OT payout uses the earned month snapshot entries and historic OT rates', () => {
  const entries = [{ id: 'current', date: '2027-01-02', type: 'ot', hours: 1, otCategory: 'legacy' }];
  const c = makeCalculator(entries, { basic: 50000, otRate: 999, ot125Rate: 999, ot150Rate: 999, otDelay: 2 });
  c.state.history = [{ month: '2026-11', entries: [
    { id: 'old1', date: '2026-11-03', type: 'ot', hours: 1, otCategory: 'legacy' },
    { id: 'old2', date: '2026-11-04', type: 'ot', hours: 2, otCategory: 'ot125' },
  ], settings: { otRate: 100, ot125Rate: 200, ot150Rate: 300 } }];
  const january = c.calc('2027-01');
  assert.equal(january.otSourceMonth, '2026-11');
  close(january.ot, 3, 'November snapshot OT hours');
  close(january.otPay, 500, 'historic legacy and 1.25 rates are respected');
});

test('Zero-month OT delay preserves same-month salary calculation', () => {
  const entries = [{ id: 'ot', date: '2027-01-03', type: 'ot', hours: 2, otCategory: 'legacy' }];
  const c = makeCalculator(entries, { basic: 50000, otRate: 250, otDelay: 0 });
  const january = c.calc('2027-01');
  assert.equal(january.otSourceMonth, '2027-01');
  close(january.ot, 2, 'same-month OT hours with no delay');
  close(january.otPay, 500, 'same-month OT pay with no delay');
});

test('Dashboard shares the current salary calculation with its dependent panels', () => {
  assert.ok(html.includes("function renderActiveTab(id=window.SalaryProSmartRender?.getActiveTab?.())") && html.includes("const currentCalculation=calc();\n   renderCore(currentCalculation,'dashboard');\n   renderSmartInsights(currentCalculation)"), 'Dashboard must share one salary calculation with its dependent panels through the active-view renderer');
  assert.ok(html.includes("function renderCore(c=calc(),mode='all')"));
  assert.ok(html.includes('function renderSmartInsights(c=calc())'));
  assert.ok(html.includes('otSourceMonth=otSourceMonthForPayout(m)'));
  assert.ok(html.includes('savedOtEarningsForMonth(m),hours=earned.ot,amount=earned.otPay'));
  const coreStart=html.indexOf("function renderCore(c=calc(),mode='all')");
  const coreEnd=html.indexOf('\nfunction renderAttendanceCalendar',coreStart);
  const coreRender=html.slice(coreStart,coreEnd);
  assert.ok(coreRender.includes('renderChart(c);')&&coreRender.includes('renderOTLedger(c);')&&coreRender.includes('renderAnnualLeaveSummary(month(),c);'),
    'Dashboard core renderer must keep its chart, OT ledger and annual leave summary dependent on the supplied calculation.');
  assert.ok(html.includes("renderCore(currentCalculation,'dashboard')"),
    'The single calculated dashboard result must be passed to the dependent dashboard panels.');
});

process.stdout.write('\n' + passed + ' salary and Calendar regression tests passed.\n');
