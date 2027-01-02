'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parse } = require('../www/paysheet-ocr-parser.js');

function paysheet({ otLines = ['OT 3000.00','OT 3000.00'], dedLine = 'Tot.Ded 6500.00',
  net = 'Net Pay 70000.00', gross = 'Gross Pay 76500.00' } = {}) {
  return [
    'Salary Month January 2027',
    'Basic 50000.00',
    'Language 1500.00',
    'Travelling 1500.00',
    'Special Allowance 2500.00',
    'C.O.L. 10000.00',
    'Incentive 5000.00',
    ...otLines,
    gross,
    ...(dedLine ? [dedLine] : []),
    net
  ].join('\n');
}

const normal = parse(paysheet());
assert.equal(normal.ot, 6000);
assert.equal(normal.otDerived, false);
assert.equal(normal.otMismatch, false);
assert.equal(normal.otExpected, 6000);
assert.equal(normal.ded, 6500);
assert.equal(normal.dedDerived, false);
assert.equal(normal.dedMismatch, false);
assert.equal(normal.dedExpected, 6500);

const missingOt = parse(paysheet({ otLines: [] }));
assert.equal(missingOt.ot, null);
assert.equal(missingOt.otDerived, true);
assert.equal(missingOt.otEstimate, 6000);
assert.equal(missingOt.otExpected, 6000);

const mismatchedOt = parse(paysheet({ otLines: ['OT 5000.00'] }));
assert.equal(mismatchedOt.ot, 5000);
assert.equal(mismatchedOt.otDerived, false);
assert.equal(mismatchedOt.otMismatch, true);
assert.equal(mismatchedOt.otExpected, 6000);

const missingDed = parse(paysheet({ dedLine: '' }));
assert.equal(missingDed.ded, null);
assert.equal(missingDed.dedDerived, true);
assert.equal(missingDed.dedEstimate, 6500);
assert.equal(missingDed.dedExpected, 6500);

const mismatchedDed = parse(paysheet({ dedLine: 'Tot.Ded 8000.00' }));
assert.equal(mismatchedDed.ded, 8000);
assert.equal(mismatchedDed.dedDerived, false);
assert.equal(mismatchedDed.dedMismatch, true);
assert.equal(mismatchedDed.dedExpected, 6500);

const negativeOt = parse(paysheet({ otLines: [], gross: 'Gross Pay 70000.00' }));
assert.equal(negativeOt.ot, null);
assert.equal(negativeOt.otDerived, false);
assert.equal(negativeOt.otEstimate, null);
assert.equal(negativeOt.otIssue, 'known_earnings_exceed_gross');
const paidNet = parse(paysheet({ net: 'PAID: 70000.00' }));
assert.equal(paidNet.net, 70000, 'The PAID fallback label must remain supported.');
const netAboveGross = parse(paysheet({ dedLine: '', net: 'Net Pay 77000.00' }));
assert.equal(netAboveGross.ded, null);
assert.equal(netAboveGross.dedDerived, false);
assert.equal(netAboveGross.dedEstimate, null);
assert.equal(netAboveGross.dedIssue, 'net_exceeds_gross');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const uiStart = html.indexOf('function paysheetFormatAmount(value){');
const saveStart = html.indexOf('async function savePaysheet(){', uiStart);
const saveEnd = html.indexOf('function renderPaysheets()', saveStart);
assert.ok(uiStart >= 0 && saveStart > uiStart && saveEnd > saveStart,
  'Paysheet review and save functions must exist.');
const uiAndExtract = html.slice(uiStart, saveStart);
const saveSource = html.slice(saveStart, saveEnd);

function createUi(text, language = 'en') {
  const ids = ['ps_basic','ps_cola','ps_inc','ps_ot','ps_bata','ps_epf','ps_ded','ps_net'];
  const elements = Object.fromEntries(ids.map(id => [id, { value: '' }]));
  elements.ps_month = { value: '2027-01' };
  elements.paysheetText = { value: text };
  elements.paysheetConfirmReview = { checked: true };
  elements.paysheetOcrReviewStatus = { textContent: '' };
  const alerts = [];
  const state = { paysheets: [] };
  let persistCalls = 0;
  const sandbox = {
    window: { SalaryPaysheetParser: { parse } },
    document: { getElementById: id => elements[id] || null },
    lang: language,
    paysheetLastParse: null,
    validMonthString: value => /^\d{4}-\d{2}$/.test(value),
    state,
    persistAndConfirm: async () => { persistCalls++; return true; },
    renderPaysheets: () => {},
    applyLanguage: () => {},
    alert: message => { alerts.push(String(message)); },
    Date, Number, Math, JSON, Promise, Error
  };
  vm.createContext(sandbox);
  const extract = vm.runInContext(uiAndExtract + '\nextractPaysheetValues;', sandbox);
  const save = vm.runInContext(saveSource + '\nsavePaysheet;', sandbox);
  extract(text);
  return { elements, alerts, state, save, get persistCalls() { return persistCalls; } };
}

(async () => {
const missingFieldsUi = createUi(paysheet({ otLines: [], dedLine: '' }));
assert.equal(missingFieldsUi.elements.ps_ot.value, '');
assert.equal(missingFieldsUi.elements.ps_ded.value, '');
assert.match(missingFieldsUi.elements.paysheetOcrReviewStatus.textContent, /OT was not read/);
assert.match(missingFieldsUi.elements.paysheetOcrReviewStatus.textContent, /Total deductions were not read/);
await missingFieldsUi.save();
assert.equal(missingFieldsUi.persistCalls, 0, 'An estimated OT value cannot be saved by omission.');
assert.match(missingFieldsUi.alerts.at(-1), /Read the OT amount/);

const otMismatchUi = createUi(paysheet({ otLines: ['OT 5000.00'] }));
assert.equal(otMismatchUi.elements.ps_ot.value, '5000');
assert.match(otMismatchUi.elements.paysheetOcrReviewStatus.textContent, /OT Rs\. 5,000\.00 disagrees/);
await otMismatchUi.save();
assert.equal(otMismatchUi.persistCalls, 0);
assert.match(otMismatchUi.alerts.at(-1), /correct the OT field/);
otMismatchUi.elements.ps_ot.value = '6000';
await otMismatchUi.save();
assert.equal(otMismatchUi.persistCalls, 1);
assert.equal(otMismatchUi.state.paysheets[0].values.ot, 6000);

const dedMismatchUi = createUi(paysheet({ dedLine: 'Tot.Ded 8000.00' }));
assert.match(dedMismatchUi.elements.paysheetOcrReviewStatus.textContent, /OCR deductions Rs\. 8,000\.00 disagree/);
await dedMismatchUi.save();
assert.equal(dedMismatchUi.persistCalls, 0);
dedMismatchUi.elements.ps_ded.value = '6500';
await dedMismatchUi.save();
assert.equal(dedMismatchUi.persistCalls, 1);
assert.equal(dedMismatchUi.state.paysheets[0].values.ded, 6500);

const impossibleOtUi = createUi(paysheet({ otLines: ['OT 1000.00'], gross: 'Gross Pay 70000.00' }));
assert.match(impossibleOtUi.elements.paysheetOcrReviewStatus.textContent, /already exceed Gross Pay/);
assert.doesNotMatch(impossibleOtUi.elements.paysheetOcrReviewStatus.textContent, /Rs\. 0\.00/);

const impossibleDedUi = createUi(paysheet({ dedLine: 'Tot.Ded 100.00', net: 'Net Pay 77000.00' }));
assert.match(impossibleDedUi.elements.paysheetOcrReviewStatus.textContent, /Net Pay exceeds Gross Pay/);
assert.doesNotMatch(impossibleDedUi.elements.paysheetOcrReviewStatus.textContent, /Rs\. 0\.00/);

const sinhalaUi = createUi(paysheet({ otLines: [] }), 'si');
assert.match(sinhalaUi.elements.paysheetOcrReviewStatus.textContent, /පරීක්ෂාව අවශ්‍යයි/);
assert.match(sinhalaUi.elements.paysheetOcrReviewStatus.textContent, /OT මුදල OCR මඟින් කියවා නැහැ/);

const totalAssertions = ('use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parse } = require('../www/paysheet-ocr-parser.js');

function paysheet({ otLines = ['OT 3000.00','OT 3000.00'], dedLine = 'Tot.Ded 6500.00',
  net = 'Net Pay 70000.00', gross = 'Gross Pay 76500.00' } = {}) {
  return [
    'Salary Month January 2027',
    'Basic 50000.00',
    'Language 1500.00',
    'Travelling 1500.00',
    'Special Allowance 2500.00',
    'C.O.L. 10000.00',
    'Incentive 5000.00',
    ...otLines,
    gross,
    ...(dedLine ? [dedLine] : []),
    net
  ].join('\n');
}

const normal = parse(paysheet());
assert.equal(normal.ot, 6000);
assert.equal(normal.otDerived, false);
assert.equal(normal.otMismatch, false);
assert.equal(normal.otExpected, 6000);
assert.equal(normal.ded, 6500);
assert.equal(normal.dedDerived, false);
assert.equal(normal.dedMismatch, false);
assert.equal(normal.dedExpected, 6500);

const missingOt = parse(paysheet({ otLines: [] }));
assert.equal(missingOt.ot, null);
assert.equal(missingOt.otDerived, true);
assert.equal(missingOt.otEstimate, 6000);
assert.equal(missingOt.otExpected, 6000);

const mismatchedOt = parse(paysheet({ otLines: ['OT 5000.00'] }));
assert.equal(mismatchedOt.ot, 5000);
assert.equal(mismatchedOt.otDerived, false);
assert.equal(mismatchedOt.otMismatch, true);
assert.equal(mismatchedOt.otExpected, 6000);

const missingDed = parse(paysheet({ dedLine: '' }));
assert.equal(missingDed.ded, null);
assert.equal(missingDed.dedDerived, true);
assert.equal(missingDed.dedEstimate, 6500);
assert.equal(missingDed.dedExpected, 6500);

const mismatchedDed = parse(paysheet({ dedLine: 'Tot.Ded 8000.00' }));
assert.equal(mismatchedDed.ded, 8000);
assert.equal(mismatchedDed.dedDerived, false);
assert.equal(mismatchedDed.dedMismatch, true);
assert.equal(mismatchedDed.dedExpected, 6500);

const negativeOt = parse(paysheet({ otLines: [], gross: 'Gross Pay 70000.00' }));
assert.equal(negativeOt.ot, null);
assert.equal(negativeOt.otDerived, false);
assert.equal(negativeOt.otEstimate, null);
assert.equal(negativeOt.otIssue, 'known_earnings_exceed_gross');
const netAboveGross = parse(paysheet({ dedLine: '', net: 'Net Pay 77000.00' }));
assert.equal(netAboveGross.ded, null);
assert.equal(netAboveGross.dedDerived, false);
assert.equal(netAboveGross.dedEstimate, null);
assert.equal(netAboveGross.dedIssue, 'net_exceeds_gross');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const uiStart = html.indexOf('function paysheetFormatAmount(value){');
const saveStart = html.indexOf('async function savePaysheet(){', uiStart);
const saveEnd = html.indexOf('function renderPaysheets()', saveStart);
assert.ok(uiStart >= 0 && saveStart > uiStart && saveEnd > saveStart,
  'Paysheet review and save functions must exist.');
const uiAndExtract = html.slice(uiStart, saveStart);
const saveSource = html.slice(saveStart, saveEnd);

function createUi(text, language = 'en') {
  const ids = ['ps_basic','ps_cola','ps_inc','ps_ot','ps_bata','ps_epf','ps_ded','ps_net'];
  const elements = Object.fromEntries(ids.map(id => [id, { value: '' }]));
  elements.ps_month = { value: '2027-01' };
  elements.paysheetText = { value: text };
  elements.paysheetConfirmReview = { checked: true };
  elements.paysheetOcrReviewStatus = { textContent: '' };
  const alerts = [];
  const state = { paysheets: [] };
  let persistCalls = 0;
  const sandbox = {
    window: { SalaryPaysheetParser: { parse } },
    document: { getElementById: id => elements[id] || null },
    lang: language,
    paysheetLastParse: null,
    validMonthString: value => /^\d{4}-\d{2}$/.test(value),
    state,
    persistAndConfirm: async () => { persistCalls++; return true; },
    renderPaysheets: () => {},
    applyLanguage: () => {},
    alert: message => { alerts.push(String(message)); },
    Date, Number, Math, JSON, Promise, Error
  };
  vm.createContext(sandbox);
  const extract = vm.runInContext(uiAndExtract + '\nextractPaysheetValues;', sandbox);
  const save = vm.runInContext(saveSource + '\nsavePaysheet;', sandbox);
  extract(text);
  return { elements, alerts, state, save, get persistCalls() { return persistCalls; } };
}

const missingFieldsUi = createUi(paysheet({ otLines: [], dedLine: '' }));
assert.equal(missingFieldsUi.elements.ps_ot.value, '');
assert.equal(missingFieldsUi.elements.ps_ded.value, '');
assert.match(missingFieldsUi.elements.paysheetOcrReviewStatus.textContent, /OT was not read/);
assert.match(missingFieldsUi.elements.paysheetOcrReviewStatus.textContent, /Total deductions were not read/);
await missingFieldsUi.save();
assert.equal(missingFieldsUi.persistCalls, 0, 'An estimated OT value cannot be saved by omission.');
assert.match(missingFieldsUi.alerts.at(-1), /Read the OT amount/);

const otMismatchUi = createUi(paysheet({ otLines: ['OT 5000.00'] }));
assert.equal(otMismatchUi.elements.ps_ot.value, '5000');
assert.match(otMismatchUi.elements.paysheetOcrReviewStatus.textContent, /OT Rs\. 5,000\.00 disagrees/);
await otMismatchUi.save();
assert.equal(otMismatchUi.persistCalls, 0);
assert.match(otMismatchUi.alerts.at(-1), /correct the OT field/);
otMismatchUi.elements.ps_ot.value = '6000';
await otMismatchUi.save();
assert.equal(otMismatchUi.persistCalls, 1);
assert.equal(otMismatchUi.state.paysheets[0].values.ot, 6000);

const dedMismatchUi = createUi(paysheet({ dedLine: 'Tot.Ded 8000.00' }));
assert.match(dedMismatchUi.elements.paysheetOcrReviewStatus.textContent, /OCR deductions Rs\. 8,000\.00 disagree/);
await dedMismatchUi.save();
assert.equal(dedMismatchUi.persistCalls, 0);
dedMismatchUi.elements.ps_ded.value = '6500';
await dedMismatchUi.save();
assert.equal(dedMismatchUi.persistCalls, 1);
assert.equal(dedMismatchUi.state.paysheets[0].values.ded, 6500);

const sinhalaUi = createUi(paysheet({ otLines: [] }), 'si');
assert.match(sinhalaUi.elements.paysheetOcrReviewStatus.textContent, /පරීක්ෂාව අවශ්‍යයි/);
assert.match(sinhalaUi.elements.paysheetOcrReviewStatus.textContent, /OT මුදල OCR මඟින් කියවා නැහැ/);

console.log('Paysheet OCR reconciliation and manual-review tests passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
