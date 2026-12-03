#!/usr/bin/env node
// Regression tests for Sally's natural-language month selection.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const start = html.indexOf('function sallyMonthFromText(');
const end = html.indexOf('\nfunction sallySalaryData(', start);
if (start < 0 || end < 0) throw new Error('Could not locate Sally month parser');

const context = { month: () => '2026-12' };
vm.createContext(context);
vm.runInContext(html.slice(start, end) + '\nglobalThis.parseMonth = sallyMonthFromText;', context);

const cases = [
  ['October මාසේ OT කොහොමද මගේ', '2026-10'],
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
process.stdout.write('\n' + cases.length + ' Sally month parser tests passed.\n');
