'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const admin = fs.readFileSync(path.join(root, 'admin', 'index.html'), 'utf8');
const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');

assert.match(admin, /async function loadSallyAiAnalytics\(\)/);
const start = admin.indexOf('async function loadSallyAiAnalytics()');
const end = admin.indexOf('$("refreshSallyAi")', start);
assert.ok(start >= 0 && end > start, 'Admin Sally analytics loader must exist');
const source = admin.slice(start, end);
assert.doesNotMatch(source, /collectionGroup\s*\(/,
  'Admin analytics must not query every Firestore collection named daily');
assert.match(source, /collection\(db,"sallyAiUsage",uid,"daily"\)/,
  'Admin analytics must query only the Sally usage daily subcollection');
assert.match(source, /i\+=20/,
  'Per-user metrics queries must be batched to limit concurrent Firestore reads');
assert.match(rules, /match \/sallyAiUsage\/\{userId\}\/daily\/\{dayId\}/);
assert.match(rules, /allow read: if isAdmin\(\)/);
assert.doesNotMatch(rules, /match \/\{path=\*\*\}\/daily\//);
process.stdout.write('PASS Admin Sally analytics reads only Sally usage subcollections\n');
process.stdout.write('PASS Firestore Admin read scope does not expose unrelated daily collections\n');
