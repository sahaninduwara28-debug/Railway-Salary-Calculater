'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');

const helperStart = html.indexOf('function csvSafeCell(value){');
const exportStart = html.indexOf('function exportCSV(){', helperStart);
assert.ok(helperStart >= 0, 'Employee CSV safe-cell helper must exist.');
assert.ok(exportStart > helperStart, 'CSV helper must appear before exportCSV().');

const helperSource = html.slice(helperStart, exportStart);
const csvSafeCell = vm.runInNewContext(helperSource + '\ncsvSafeCell;');

assert.equal(csvSafeCell('Normal note'), '"Normal note"');
assert.equal(csvSafeCell('Night duty, platform 2'), '"Night duty, platform 2"');
assert.equal(csvSafeCell('He said "hello"'), '"He said ""hello"""');
assert.equal(csvSafeCell('=1+1'), "\"'=1+1\"");
assert.equal(csvSafeCell('+SUM(1,2)'), "\"'+SUM(1,2)\"");
assert.equal(csvSafeCell('-1+1'), "\"'-1+1\"");
assert.equal(csvSafeCell('@SUM(1,2)'), "\"'@SUM(1,2)\"");
assert.equal(csvSafeCell(' \t=HYPERLINK("https://evil.example","Open")'),
  "\"' \t=HYPERLINK(\"\"https://evil.example\"\",\"\"Open\"\")\"");
assert.equal(csvSafeCell('\r+CMD'), "\"'\r+CMD\"");
assert.equal(csvSafeCell('-12.50'), '"-12.50"', 'A plain negative numeric value must remain numeric-compatible.');

const exportFunction = html.slice(exportStart, html.indexOf('function downloadBlob(', exportStart));
assert.ok(exportFunction.includes('row.map(csvSafeCell)'), 'Every exported employee CSV cell must pass through the safe-cell helper.');
assert.ok(!exportFunction.includes("String(v).replace"), 'The old quoting-only export implementation must be removed.');

console.log('Employee CSV formula-injection regression checks passed (14 assertions).');
