#!/usr/bin/env node
/**
 * Property-based invariant tests for Salary Pro's existing production calculator.
 *
 * The calculator is extracted from www/index.html so this suite tests the actual
 * application formulas rather than a copied reference implementation. Generated
 * records/settings are synthetic and are never persisted or sent to a service.
 *
 * This is a test-only pilot: it must not change payroll rules or production data.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const fc = require('fast-check');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');

function extractBetween(startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker, start);
  if (start < 0 || end < 0 || end <= start) {
    throw new Error('Could not locate production code markers: ' + startMarker + ' / ' + endMarker);
  }
  return html.slice(start, end);
}

const calculatorSource = extractBetween('function annualLeaveUsage(m)', 'function render(){');

function monthText(month) {
  return '2026-' + String(month).padStart(2, '0');
}

const entryArbitrary = fc.record({
  month: fc.integer({ min: 1, max: 12 }),
  day: fc.integer({ min: 1, max: 28 }),
  type: fc.constantFrom('med', 'cas', 'half', 'short', 'duty', 'ot', 'bata'),
  hours: fc.integer({ min: 1, max: 30 }),
  otCategory: fc.constantFrom('ot125', 'ot150', 'legacy'),
}).map(({ month, day, ...entry }) => ({
  ...entry,
  date: monthText(month) + '-' + String(day).padStart(2, '0'),
}));

const entriesArbitrary = fc.array(entryArbitrary, { maxLength: 120 });

const settingsArbitrary = fc.record({
  basic: fc.integer({ min: 0, max: 250000 }),
  cola: fc.integer({ min: 0, max: 80000 }),
  inc: fc.integer({ min: 0, max: 50000 }),
  otRate: fc.integer({ min: 0, max: 5000 }),
  ot125Rate: fc.integer({ min: 0, max: 5000 }),
  ot150Rate: fc.integer({ min: 0, max: 5000 }),
  bataRate: fc.integer({ min: 0, max: 5000 }),
  epfPct: fc.integer({ min: 0, max: 100 }),
  employerEpfPct: fc.integer({ min: 0, max: 100 }),
  etfPct: fc.integer({ min: 0, max: 100 }),
  advance: fc.integer({ min: 0, max: 250000 }),
  freeShort: fc.integer({ min: 0, max: 12 }),
  extraShort: fc.integer({ min: 0, max: 5 }),
  medQ: fc.integer({ min: 1, max: 40 }),
  casQ: fc.integer({ min: 1, max: 40 }),
  annualCasualQuota: fc.integer({ min: 1, max: 40 }),
  annualMedicalQuota: fc.integer({ min: 1, max: 40 }),
  tiers: fc.constant(''),
}).map((settings) => ({ ...settings, payItems: [] }));

function makeCalculator(entries, settings) {
  const context = {
    state: { entries, settings, payrollInputs: {} },
    entriesFor: (month) => entries.filter((entry) => entry.date.slice(0, 7) === month),
    month: () => '2026-06',
  };
  vm.createContext(context);
  vm.runInContext(calculatorSource, context);
  return context;
}

function close(actual, expected, message) {
  assert.ok(
    Number.isFinite(actual) && Number.isFinite(expected) && Math.abs(actual - expected) < 1e-7,
    message + ': expected ' + expected + ', received ' + actual
  );
}

const properties = [
  {
    name: 'OT hours and payment subtotals always reconcile to the calculator totals',
    property: fc.property(entriesArbitrary, settingsArbitrary, fc.integer({ min: 1, max: 12 }), (entries, settings, month) => {
      const result = makeCalculator(entries, settings).calc(monthText(month));
      close(
        result.ot,
        result.legacyOtHours + result.ot125Hours + result.ot150Hours,
        'total OT hours'
      );
      close(
        result.otPay,
        result.legacyOtPay + result.ot125Pay + result.ot150Pay,
        'total OT payment'
      );
      assert.ok(result.legacyOtHours >= 0 && result.ot125Hours >= 0 && result.ot150Hours >= 0);
      assert.ok(result.otPay >= 0);
    }),
  },
  {
    name: 'gross and net pay always reconcile to the displayed salary components',
    property: fc.property(entriesArbitrary, settingsArbitrary, fc.integer({ min: 1, max: 12 }), (entries, settings, month) => {
      const result = makeCalculator(entries, settings).calc(monthText(month));
      close(
        result.gross,
        result.base + result.cola + result.inc + result.otPay + result.bataPay + result.configuredEarnings,
        'gross pay components'
      );
      close(
        result.net,
        result.gross - result.epf - result.advance - result.leaveCut - result.configuredDeductions,
        'net pay components'
      );
      assert.ok(result.gross >= 0);
      assert.ok(result.epf >= 0 && result.leaveCut >= 0 && result.configuredDeductions >= 0);
      assert.ok(result.net <= result.gross + 1e-7);
    }),
  },
  {
    name: 'annual leave usage never decreases and remaining balances stay within quota',
    property: fc.property(entriesArbitrary, settingsArbitrary, (entries, settings) => {
      const calculator = makeCalculator(entries, settings);
      let previous = null;
      for (let month = 1; month <= 12; month += 1) {
        const usage = calculator.annualLeaveUsage(monthText(month));
        assert.ok(usage.casualUsed >= 0 && usage.medicalUsed >= 0);
        assert.ok(usage.casualRemaining >= 0 && usage.casualRemaining <= usage.casualQuota);
        assert.ok(usage.medicalRemaining >= 0 && usage.medicalRemaining <= usage.medicalQuota);
        assert.ok(usage.casualExcessThisMonth >= 0 && usage.medicalExcessThisMonth >= 0);
        if (previous) {
          assert.ok(usage.casualUsed >= previous.casualUsed, 'casual usage must not decrease');
          assert.ok(usage.medicalUsed >= previous.medicalUsed, 'medical usage must not decrease');
          assert.ok(usage.casualRemaining <= previous.casualRemaining, 'casual balance must not increase');
          assert.ok(usage.medicalRemaining <= previous.medicalRemaining, 'medical balance must not increase');
        }
        previous = usage;
      }
    }),
  },
];

for (let index = 0; index < properties.length; index += 1) {
  const item = properties[index];
  fc.assert(item.property, {
    numRuns: 250,
    seed: 20261217 + index,
    endOnFailure: true,
  });
  process.stdout.write('PASS ' + item.name + ' (250 generated cases)\n');
}

process.stdout.write('\n3 fast-check properties passed (750 generated cases total).\n');
