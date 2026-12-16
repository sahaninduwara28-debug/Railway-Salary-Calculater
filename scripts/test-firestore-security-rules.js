#!/usr/bin/env node
'use strict';

// Static policy regression tests for the production Firestore rules.
// This does not replace Firebase Emulator rules-unit-testing; it protects
// the critical ownership, consent and server-only collection invariants.

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const rulesPath = path.join(__dirname, '..', 'firestore.rules');
const rules = fs.readFileSync(rulesPath, 'utf8');

function section(source, startMarker, endMarker, label) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0 && end > start, label + ' section markers must exist');
  return source.slice(start, end);
}

const consent = section(
  rules,
  'function hasCloudConsent()',
  'match /users/{userId}',
  'Cloud consent'
);
assert.match(consent, /request\.resource\.data\.privacyConsent\.accepted == true/);
assert.match(consent, /request\.resource\.data\.privacyConsent\.version == 'salarypro-cloud-consent-v1'/);
assert.match(consent, /request\.resource\.data\.privacyConsent\.userUid == request\.auth\.uid/);
assert.match(consent, /request\.resource\.data\.privacyConsent\.acceptedAt is string/);

const userRules = section(
  rules,
  'match /users/{userId}',
  '// Admin-only collection-group reads',
  'User backup'
);
assert.match(userRules, /allow get, list: if signedIn\(\) && request\.auth\.uid == userId;/);
assert.match(
  userRules,
  /allow create, update: if signedIn\(\)\s*&& request\.auth\.uid == userId\s*&& hasCloudConsent\(\);/
);
assert.match(userRules, /allow delete: if signedIn\(\) && request\.auth\.uid == userId;/);
assert.doesNotMatch(userRules, /isAdmin\(\)/,
  'Admin must not receive direct client access to user backup documents');

const serverOnlyCollections = [
  'vaultOtp',
  'vaultRecoveryTokens',
  'vaultTotpFactors',
  'vaultRecoverySettings',
  'vaultTotpEnrollments',
  'calendarTokens',
  'adminVaultAudit'
];
for (const collection of serverOnlyCollections) {
  const escaped = collection.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    'match\\s+\\/' + escaped + '\\/\\{document=\\*\\*\\}\\s*\\{\\s*allow\\s+read,\\s*write:\\s*if\\s+false;'
  );
  assert.match(rules, pattern, collection + ' must remain server-only');
}

const sallyUsage = section(
  rules,
  'match /sallyAiUsage/{userId}/daily/{dayId}',
  '// These collections contain one-time codes',
  'Sally AI usage'
);
assert.match(sallyUsage, /request\.auth\.uid == userId/,
  'Sally usage documents must be scoped to their owning account');
assert.match(sallyUsage, /allow delete: if false;/,
  'Client deletion of usage audit counters must remain disabled');

const keyList = sallyUsage.match(/data\.keys\(\)\.hasOnly\(\[([\s\S]*?)\]\)/);
assert.ok(keyList, 'Sally usage records must use an explicit field allow-list');
const allowedKeys = [...keyList[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
for (const forbidden of [
  'prompt', 'response', 'message', 'salary', 'attendance',
  'overtime', 'leave', 'paysheet', 'nic', 'employeeId'
]) {
  assert.ok(!allowedKeys.includes(forbidden),
    'Sally usage telemetry must not allow sensitive field: ' + forbidden);
}
assert.ok(allowedKeys.includes('totalRequests'));
assert.ok(allowedKeys.includes('lastLatencyMs'));
assert.ok(allowedKeys.includes('model'));

console.log('PASS: user backup reads and deletes are restricted to the signed-in owner.');
console.log('PASS: user backup writes require versioned, UID-bound cloud consent.');
console.log('PASS: vault OTP/recovery, calendar token and admin audit collections are server-only.');
console.log('PASS: Sally AI usage telemetry has an explicit privacy-safe field allow-list.');
console.log('4 Firestore security policy groups passed.');
