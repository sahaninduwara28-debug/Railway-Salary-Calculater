#!/usr/bin/env node
// Regression tests for Sally's English/Sinhala month parsing and annual leave aggregation.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const start = html.indexOf('function sallyMonthFromText(');
const end = html.indexOf('\nfunction sallySalaryData(', start);
if (start < 0 || end < 0) throw new Error('Could not locate Sally month/year helpers');

const context = {
  month: () => '2026-12',
  validMonthString: value => /^\\d{4}-(0[1-9]|1[0-2])$/.test(String(value || '')),
  state: {
    settings: { annualCasualQuota: 21, annualMedicalQuota: 24 },
    entries: [
      { date: '2026-01-12', type: 'cas' },
      { date: '2026-02-10', type: 'half' },
      { date: '2026-04-08', type: 'med' },
      { date: '2026-10-11', type: 'short' },
      { date: '2026-11-02', type: 'cas' },
      { date: '2025-12-20', type: 'med' }
    ]
  }
};
vm.createContext(context);
vm.runInContext(
  html.slice(start, end) +
  '\nglobalThis.parseMonth = sallyMonthFromText;' +
  '\nglobalThis.parseYear = sallyYearFromText;' +
  '\nglobalThis.annualLeaveData = sallyAnnualLeaveData;',
  context
);

const cases = [
  ['October මාසේ OT කොහොමද මගේ', '2026-10'],
  ['ඔක්තෝම්බර් මාසේ OT පැය ගණන කියද', '2026-10'],
  ['ඔක්තෝබර් මාසේ OT', '2026-10'],
  ['ඔක්තොම්බර් මාසේ OT', '2026-10'],
  ['oct 2025 salary', '2025-10'],
  ['2025-03 OT', '2025-03'],
  ['March 2027 attendance', '2027-03'],
  ['May month', '2026-05'],
  ['ඔක්තෝබර් මාසේ OT', '2026-10'],
  ['පසුගිය මාසයේ වැටුප', '2026-11'],
  ['ඊළඟ මාසේ OT', '2027-01'],
  ['next October', '2027-10'],
  ['December OT', '2026-12'],
  ['generic question', '2026-12']
];

for (const [query, expected] of cases) {
  const actual = context.parseMonth(query);
  assert.equal(actual, expected, 'month parsing failed for: ' + query);
  process.stdout.write('PASS ' + query + ' -> ' + actual + '\n');
}

assert.equal(context.parseYear('මේ වසරේ නිවාඩු ගණන කියද'), '2026');
assert.equal(context.parseYear('2024 වසරේ නිවාඩු'), '2024');

const annual = context.annualLeaveData('2026', '2026-10');
assert.equal(annual.casualEntries, 1, 'Only Casual entries through the cutoff month must count');
assert.equal(annual.halfDays, 1);
assert.equal(annual.casualUsed, 1.5, 'Half-days must count as half a Casual day');
assert.equal(annual.medicalUsed, 1);
assert.equal(annual.shortLeaves, 1);
assert.equal(annual.casualRemaining, 19.5);
assert.equal(annual.medicalRemaining, 23);
assert.equal(annual.through, '2026-10');

process.stdout.write('\n' + cases.length + ' month parser cases and annual leave aggregation tests passed.\n');
