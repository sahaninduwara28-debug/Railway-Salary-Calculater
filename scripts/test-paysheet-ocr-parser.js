'use strict';

const assert = require('node:assert/strict');
const { parse } = require('../www/paysheet-ocr-parser.js');

const text = [
  'Salary Month January 2027',
  'Basic 50000.00',
  'Language 1500.00',
  'Travelling 1500.00',
  'Special Allowance 2500.00',
  'C.O.L. 10000.00',
  'Incentive 5000.00',
  'OT 3000.00',
  'OT 3000.00',
  'Gross Pay 76500.00',
  'Tot.Ded 6500.00',
  'Net Pay 70000.00'
].join('\n');

const result = parse(text);

assert.equal(result.month, '2027-01', 'salary month should still be extracted');
assert.equal(result.bata, 5500, 'equal-valued allowance rows must both be counted');
assert.equal(result.ot, 6000, 'equal-valued OT rows must both be counted');
assert.equal(result.gross, 76500, 'gross pay should remain read from the paysheet');
assert.equal(result.net, 70000, 'net pay should remain read from the paysheet');
assert.equal(result.ded, 6500, 'deductions should remain consistent');
assert.equal(result.otDerived, false, 'matching OT rows should not be replaced by derived OT');
assert.equal(result.dedDerived, false, 'matching deductions should not be replaced by derived deductions');

console.log('Paysheet OCR parser regression checks passed (8 assertions).');
