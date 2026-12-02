#!/usr/bin/env node
// Static safety regression: imported encrypted backups must validate before vault replacement.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const vault = fs.readFileSync(path.join(__dirname, '..', 'www', 'vault.js'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');

const start = vault.indexOf('async function previewEnvelope(');
const end = vault.indexOf('async function unlock(', start);
assert(start >= 0 && end > start, 'previewEnvelope must exist before unlock');
const preview = vault.slice(start, end);
assert.match(preview, /decryptEnvelope\(envelope, password\)/);
assert.doesNotMatch(preview, /idbPut\(|dataKey\s*=|envelopeCache\s*=|localStorage\.setItem/);

function assertOrder(label, source, previewCall, validationCall, commitCall) {
  const p = source.indexOf(previewCall);
  const v = source.indexOf(validationCall, p + 1);
  const c = source.indexOf(commitCall, v + 1);
  assert(p >= 0 && v > p && c > v, label + ': preview, validation and commit must occur in order');
}
assertOrder(
  'Local encrypted restore',
  app,
  'SalaryProVault.previewEnvelope(password,data.envelope)',
  'normalizeState(preview,{requireEntries:true})',
  'SalaryProVault.unlock(password,data.envelope)'
);
assertOrder(
  'Cloud encrypted restore',
  app,
  'SalaryProVault.previewEnvelope(pw,cloud.encryptedBackup)',
  'normalizeState(preview,{requireEntries:true})',
  'SalaryProVault.unlock(pw,cloud.encryptedBackup)'
);
process.stdout.write('PASS preview decrypt does not mutate vault storage or unlock state\n');
process.stdout.write('PASS local and cloud encrypted restore validate before vault commit\n');
process.stdout.write('2 encrypted restore safety tests passed.\n');
