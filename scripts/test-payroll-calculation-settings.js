#!/usr/bin/env node
/**
 * Regression tests for configurable Railway payroll settings.
 * The production normalizer and calculator are extracted directly from www/index.html.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
function extract(startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker, start);
  if (start < 0 || end < 0 || end <= start) throw new Error('Could not locate production source: ' + startMarker);
  return html.slice(start, end);
}

const automaticOTSource = extract('/* AUTO_OT_TIME_ENGINE_START */', '/* AUTO_OT_TIME_ENGINE_END */');
const timeValidatorSource = "function validTimeString(v){return typeof v==='string'&&/^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(v)}";
const normalizerSource = timeValidatorSource + '\n' + automaticOTSource + '\n' + extract('const DEFAULT_PAY_ITEMS=', "let startupDataError='';") + '\nglobalThis.__normalizeState = normalizeState;';
const calculatorSource = extract('function annualLeaveUsage(m)', 'function render(){');
const snapshotSource = extract('async function saveMonth(){', 'function payoutMonthFor(m)');
const normalizerContext = { window: {} };
vm.createContext(normalizerContext);
vm.runInContext(normalizerSource, normalizerContext);
const normalizeState = normalizerContext.__normalizeState;

function makeCalculator(entries, settings, payrollInputs) {
  const context = {
    window: {},
    validTimeString: v => typeof v === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v),
    state: { entries: entries || [], settings: settings || {}, payrollInputs: payrollInputs || {} },
    entriesFor: (m) => (entries || []).filter((entry) => entry.date.slice(0, 7) === m),
    month: () => '2026-01'
  };
  vm.createContext(context);
  vm.runInContext(calculatorSource, context);
  return context;
}
let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  process.stdout.write('PASS ' + name + '\n');
}
function close(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-8, message + ': expected ' + expected + ', got ' + actual);
}

test('legacy salary calculations remain unchanged when new payroll items are not enabled', () => {
  const c = makeCalculator([], {
    basic: 100000, cola: 10000, inc: 5000, otRate: 500, bataRate: 200,
    epfPct: 8, employerEpfPct: 12, etfPct: 3, advance: 1000
  });
  const result = c.calc('2026-01');
  close(result.gross, 115000, 'legacy gross salary');
  close(result.epf, 8000, 'employee W & OP / EPF deduction');
  close(result.employerEpf, 12000, 'employer EPF informational amount');
  close(result.etf, 3000, 'ETF informational amount');
  close(result.net, 106000, 'legacy net salary');
  close(result.configuredEarnings, 0, 'no extra earning items');
  close(result.configuredDeductions, 0, 'no extra deduction items');
});

test('new OT entries are calculated with separate 1.25/1.0 and 1.5 rates while uncategorized records retain legacy rate', () => {
  const entries = [
    { id: 'ot125', date: '2026-01-02', type: 'ot', hours: 2, otCategory: 'ot125' },
    { id: 'ot150', date: '2026-01-03', type: 'ot', hours: 3, otCategory: 'ot150' },
    { id: 'legacy', date: '2026-01-04', type: 'ot', hours: 1 }
  ];
  const c = makeCalculator(entries, { basic: 100000, otRate: 150, ot125Rate: 400, ot150Rate: 600 });
  const result = c.calc('2026-01');
  close(result.ot125Hours, 2, '1.25/1.0 OT hours');
  close(result.ot150Hours, 3, '1.5 OT hours');
  close(result.legacyOtHours, 1, 'legacy OT hours');
  close(result.ot125Pay, 800, '1.25/1.0 OT payment');
  close(result.ot150Pay, 1800, '1.5 OT payment');
  close(result.legacyOtPay, 150, 'legacy OT payment');
  close(result.ot, 6, 'total OT hours');
  close(result.otPay, 2750, 'total OT payment');
  close(result.gross, 102750, 'gross includes all OT categories');
});

test('older automatic OT records without a saved divisor retain the historic default 240', () => {
  const entries = [
    { id: 'old-auto', date: '2026-01-06', type: 'ot', hours: 14.5, otCategory: 'auto', startTime: '16:30', endTime: '07:00', otBasicSalary: 100000, rateMode: 'basic240' }
  ];
  const c = makeCalculator(entries, { basic: 150000, otDivisor: 200, otDelay: 0, epfPct: 0, advance: 0, tiers: '' });
  close(c.calc('2026-01').otPay, (5.5 * (100000 / 240) * 1.25) + (9 * (100000 / 240) * 1.5), 'legacy automatic OT stays on divisor 240');
});

test('new OT category entries use Basic Salary / 240 and saved OT-month Basic Salary', () => {
  const entries = [
    { id: 'auto', date: '2026-01-06', type: 'ot', hours: 14.5, otCategory: 'auto', startTime: '16:30', endTime: '07:00', otBasicSalary: 96000, rateMode: 'basic240' },
    { id: 'manual125', date: '2026-01-10', type: 'ot', hours: 1, otCategory: 'ot125', otBasicSalary: 120000, rateMode: 'basic240' },
    { id: 'manual150', date: '2026-01-11', type: 'ot', hours: 1, otCategory: 'ot150', otBasicSalary: 120000, rateMode: 'basic240' }
  ];
  const c = makeCalculator(entries, { basic: 150000, otRate: 150, ot125Rate: 150, ot150Rate: 150, otDelay: 0, epfPct: 0, advance: 0, tiers: '' });
  const result = c.calc('2026-01');
  close(result.ot125Hours, 6.5, '1.25x hours from automatic and manual Basic/240 entries');
  close(result.ot150Hours, 10, '1.50x hours from automatic and manual Basic/240 entries');
  close(result.ot125Pay, 3375, 'automatic 1.25x uses its saved 96,000 Basic Salary; manual 1.25x uses 120,000');
  close(result.ot150Pay, 6150, 'automatic 1.50x uses its saved 96,000 Basic Salary; manual 1.50x uses 120,000');
  close(result.otPay, 9525, 'combined Basic/240 OT amount');
  close(result.ot, 16.5, 'total OT hours across automatic and Basic/240 entries');
});

test('OT payments use the saved configurable divisor per OT record, not editable hourly rates', () => {
  const entries = [
    { id: 'auto-200', date: '2026-01-06', type: 'ot', hours: 14.5, otCategory: 'auto', startTime: '16:30', endTime: '07:00', otBasicSalary: 100000, otDivisor: 200, rateMode: 'basic240' },
    { id: 'manual-125-100', date: '2026-01-10', type: 'ot', hours: 2, otCategory: 'ot125', otBasicSalary: 100000, otDivisor: 100, rateMode: 'basic240' },
    { id: 'manual-150-100', date: '2026-01-11', type: 'ot', hours: 1, otCategory: 'ot150', otBasicSalary: 100000, otDivisor: 100, rateMode: 'basic240' }
  ];
  const c = makeCalculator(entries, { basic: 200000, otDivisor: 240, otRate: 1, ot125Rate: 2, ot150Rate: 3, otDelay: 0, epfPct: 0, advance: 0, tiers: '' });
  const result = c.calc('2026-01');
  close(result.ot125Hours, 7.5, 'combined automatic and manual 1.25x hours');
  close(result.ot150Hours, 10, 'combined automatic and manual 1.50x hours');
  close(result.ot125Pay, 5937.5, 'uses each entry stored divisor for 1.25x');
  close(result.ot150Pay, 8250, 'uses each entry stored divisor for 1.50x');
  close(result.otPay, 14187.5, 'hourly-rate settings do not override formula-derived rates');
});

test('backup normalization validates and retains automatic OT time and salary basis', () => {
  const result = normalizeState({
    entries: [{ id: 'auto-backup', date: '2026-12-01', type: 'ot', hours: 1, otCategory: 'auto', startTime: '16:30', endTime: '07:00', otBasicSalary: 100000 }],
    settings: { basic: 150000 }
  });
  assert.equal(result.entries[0].otCategory, 'auto');
  assert.equal(result.entries[0].hours, 14.5);
  assert.equal(result.entries[0].otBasicSalary, 100000);
  assert.equal(result.entries[0].rateMode, 'basic240');
  const legacyAuto = normalizeState({ entries: [{ id: 'old-auto', date: '2026-12-01', type: 'ot', hours: 1, otCategory: 'auto', startTime: '16:30', endTime: '07:00', otBasicSalary: 100000 }], settings: { basic: 150000, otDivisor: 200 } });
  assert.equal(legacyAuto.entries[0].otDivisor, 240);
});

test('fixed, percentage and manual earning and deduction items flow into gross and net pay', () => {
  const settings = {
    basic: 50000, cola: 0, inc: 0, otRate: 150, bataRate: 0, epfPct: 8,
    payItems: [
      { id: 'travel', name: 'Travelling', kind: 'earning', mode: 'manual', enabled: true, amount: 0, base: 'basic' },
      { id: 'language', name: 'Language Allowance', kind: 'earning', mode: 'percent', enabled: true, amount: 2, base: 'basic' },
      { id: 'stamp', name: 'Stamp', kind: 'deduction', mode: 'fixed', enabled: true, amount: 25, base: 'basic' },
      { id: 'insurance', name: 'Insurance', kind: 'deduction', mode: 'manual', enabled: true, amount: 0, base: 'basic' },
      { id: 'loan-interest', name: 'Loan Interest', kind: 'deduction', mode: 'manual', enabled: true, amount: 0, base: 'basic' }
    ]
  };
  const inputs = {
    '2026-01': { travel: 1050, insurance: 300, 'loan-interest': 75 },
    '2026-02': { travel: 500, insurance: 200, 'loan-interest': 0 }
  };
  const c = makeCalculator([], settings, inputs);
  const jan = c.calc('2026-01');
  close(jan.configuredEarnings, 2050, 'January configured earnings');
  close(jan.gross, 52050, 'January gross pay');
  close(jan.configuredDeductions, 400, 'January configured deductions');
  close(jan.net, 47650, 'January net pay after EPF, stamp, insurance and interest');
  const feb = c.calc('2026-02');
  close(feb.configuredEarnings, 1500, 'February configured earnings');
  close(feb.gross, 51500, 'February gross pay');
  close(feb.configuredDeductions, 225, 'February configured deductions');
  close(feb.net, 47275, 'February net pay uses February-specific manual values');
});

test('percentage payroll items can use gross pay as their configured base', () => {
  const c = makeCalculator([], {
    basic: 50000, cola: 10000, inc: 0,
    payItems: [{ id: 'gross-bonus', name: 'Gross allowance', kind: 'earning', mode: 'percent', enabled: true, amount: 5, base: 'gross' }]
  });
  close(c.calc('2026-01').configuredEarnings, 3000, 'five percent of legacy gross');
  close(c.calc('2026-01').gross, 63000, 'gross with configured earning');
});

test('old backups default to legacy OT, inherit old custom OT rates and receive disabled configurable item presets', () => {
  const result = normalizeState({
    entries: [{ id: 'old-ot', date: '2026-01-02', type: 'ot', hours: 2 }],
    settings: { otRate: 425 }
  });
  assert.equal(result.entries[0].otCategory, 'legacy');
  assert.equal(result.settings.ot125Rate, 425);
  assert.equal(result.settings.ot150Rate, 425);
  assert(result.settings.payItems.some(x => x.id === 'travelling'));
  assert(result.settings.payItems.every(x => x.enabled === false));
  assert.deepEqual(Object.keys(result.payrollInputs), []);
});

test('earned-month salary snapshots supply the Basic Salary and divisor for new OT records', () => {
  const c = makeCalculator([], { basic: 200000, otDivisor: 200 });
  c.state.history = [{ month: '2026-01', settings: { basic: 100000, otDivisor: 250 }, entries: [] }];
  assert.equal(c.basicSalaryForOTMonth('2026-01-03'), 100000);
  assert.equal(c.otDivisorForOTMonth('2026-01-03'), 250);
  assert.equal(c.basicSalaryForOTMonth('2026-02-03'), 200000);
  assert.equal(c.otDivisorForOTMonth('2026-02-03'), 200);
});

test('OT divisor defaults to 240 and preserves a valid custom divisor', () => {
  const defaulted = normalizeState({ entries: [], settings: { basic: 100000 } });
  assert.equal(defaulted.settings.otDivisor, 240);
  const custom = normalizeState({ entries: [], settings: { basic: 100000, otDivisor: 200 } });
  assert.equal(custom.settings.otDivisor, 200);
  const invalid = normalizeState({ entries: [], settings: { basic: 100000, otDivisor: 0 } });
  assert.equal(invalid.settings.otDivisor, 240);
});

test('monthly payroll amounts and custom settings survive backup normalization safely', () => {
  const result = normalizeState({
    entries: [],
    settings: {
      ot125Rate: -10,
      payItems: [
        { id: 'custom-1', name: 'Manual deduction', kind: 'deduction', mode: 'manual', enabled: true, amount: 0, base: 'basic' },
        { id: 'bad id', name: 'Bad ID', kind: 'deduction', mode: 'fixed', enabled: true, amount: 50 },
        { id: 'invalid-rate', name: 'Invalid rate', kind: 'deduction', mode: 'percent', enabled: true, amount: 150, base: 'basic' }
      ]
    },
    payrollInputs: { '2026-01': { 'custom-1': 450, invalid: -1 }, 'not-a-month': { 'custom-1': 10 } }
  });
  assert.equal(result.settings.ot125Rate, 0);
  assert.equal(result.settings.payItems.length, 1);
  assert.equal(result.settings.payItems.some(x => x.id === 'invalid-rate'), false);
  assert.equal(result.payrollInputs['2026-01']['custom-1'], 450);
  assert.equal(result.payrollInputs['2026-01'].invalid, undefined);
  assert.equal(result.payrollInputs['not-a-month'], undefined);
});

test('monthly payroll inputs are copied into immutable salary snapshots', () => {
  const context = {
    state: {
      history: [],
      settings: { basic: 50000, otDivisor: 200 },
      entries: [],
      payrollInputs: { '2026-01': { travelling: 1050, stamp: 25 } }
    },
    month: () => '2026-01',
    calc: () => ({ net: 51025, otPay: 0, inc: 0, leave: 0 }),
    entriesFor: () => [],
    persistAndConfirm: async () => true,
    renderHistory: () => {},
    alert: () => {}
  };
  vm.createContext(context);
  vm.runInContext(snapshotSource + '\nsaveMonth();', context);
  const snapshot = context.state.history[0];
  assert.equal(snapshot.immutable, true);
  assert.equal(snapshot.settings.otDivisor, 200);
  assert.equal(snapshot.payrollInputs.travelling, 1050);
  assert.equal(snapshot.payrollInputs.stamp, 25);
});

test('settings UI exposes internal OT category calculation, configurable line items and month-specific manual inputs', () => {
  assert.match(html, /id="entryOTCategory" type="hidden" value="auto"/);
  assert.doesNotMatch(html, /<select[^>]*id="entryOTCategory"/);
  assert.match(html, /OT 1\.25 \/ 1\.0/);
  assert.match(html, /OT 1\.5/);
  assert.match(html, /id="payrollEarningItems"/);
  assert.match(html, /id="payrollDeductionItems"/);
  assert.match(html, /id="payrollInputMonth"/);
  assert.match(html, /Manual each month/);
});

test('OT entry UI defaults to automatic time-based rates and shows start/end time inputs', () => {
  assert.match(html, /id="entryOTCategory" type="hidden" value="auto"/);
  assert.doesNotMatch(html, /<select[^>]*id="entryOTCategory"/);
  assert.match(html, /id="otStartTime"/);
  assert.match(html, /id="otEndTime"/);
  assert.match(html, /Calculated OT hourly rates/);
})
 
test('settings allow changing the OT divisor but do not expose editable OT hourly rates', () => {
  const builderStart = html.indexOf('function buildSettings(){');
  const builderEnd = html.indexOf('function renderPayrollItemSettings(){', builderStart);
  assert.ok(builderStart >= 0 && builderEnd > builderStart);
  const builder = html.slice(builderStart, builderEnd);
  assert.match(builder, /otDivisor/);
  assert.doesNotMatch(builder, /\['otRate'/);
  assert.doesNotMatch(builder, /\['ot125Rate'/);
  assert.doesNotMatch(builder, /\['ot150Rate'/);
  assert.match(builder, /Calculated OT hourly rates/);
});;

process.stdout.write('\n' + passed + ' configurable payroll settings regression tests passed.\n');
