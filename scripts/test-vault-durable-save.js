#!/usr/bin/env node
// Static regression: critical encrypted-data mutations must await durable vault persistence.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const app = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');

function bodyOf(signature, nextSignature) {
  const start = app.indexOf(signature);
  const end = app.indexOf(nextSignature, start + signature.length);
  assert(start >= 0 && end > start, 'Could not locate ' + signature);
  return app.slice(start, end);
}
const durable = [
  ['saveEntry', 'async function saveEntry()', 'function editEntry('],
  ['delEntry', 'async function delEntry(', 'async function saveMonth('],
  ['saveMonth', 'async function saveMonth(', 'function payoutMonthFor('],
  ['toggleOTPaid', 'async function toggleOTPaid(', 'function renderHistory('],
  ['removeHistory', 'async function removeHistory(', 'function renderChart('],
  ['saveSettings', 'async function saveSettings(', 'function profileError('],
  ['savePaysheet', 'async function savePaysheet(', 'function renderPaysheets('],
  ['removePaysheet', 'async function removePaysheet(', '// V3 live local clock/date'],
  ['Sally confirmed entry', 'async function sallyConfirmAction(', 'function sallySend(']
];
for (const [label, start, end] of durable) {
  const body = bodyOf(start, end);
  assert.match(body, /await persistAndConfirm\(\)/, label + ' must await persistAndConfirm');
}
const persistConfirm = bodyOf('async function persistAndConfirm()', 'let cloudTimer=');
assert.match(persistConfirm, /const saved=await vaultSaveQueue/);
assert.match(persistConfirm, /if\(!persist\(\)\)return false/);
assert.match(persistConfirm, /return false/);
const snapshotAction = bodyOf('async function sallyConfirmAction(', 'function sallySend(');
assert.match(snapshotAction, /const saved=await saveMonth\(\)/, 'Sally must await snapshot persistence');
const calendarCommit = bodyOf('async function commitCalendarImport(preview)', 'async function confirmCalendarImport()');
assert.match(calendarCommit, /await persistAndConfirm\(\)/, 'Google Calendar commit must await durable persistence');
assert.match(calendarCommit, /salaryProCalendarLastSync/, 'Calendar sync timestamp must be handled after the durable save');
assert.match(calendarCommit, /state\.entries=previousEntries;render\(\)/, 'Calendar state must roll back if durable save fails');
const calendarImport = bodyOf('async function importCalendar(', 'async function autoCalendarSync(');
assert.match(calendarImport, /await commitCalendarImport\(preview\)/, 'silent Calendar sync must commit its validated preview');
process.stdout.write('PASS critical entry, deletion, snapshot, OT, settings and paysheet actions await durable persistence\n');
process.stdout.write('PASS Sally and Google Calendar only report completion after durable persistence\n');
process.stdout.write('2 encrypted durable-save safety groups passed.\n');
