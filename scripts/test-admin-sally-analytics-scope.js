'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const admin = fs.readFileSync(path.join(root, 'admin', 'index.html'), 'utf8');
const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
const functions = fs.readFileSync(path.join(root, 'functions', 'index.js'), 'utf8');

// Protect the Admin capabilities that existed in the device-tested Build #893.
assert.match(admin, /collectionGroup\(db,"daily"\)/,
  'Admin Sally analytics collection-group view must remain available');
assert.match(admin, /adminListConsentedUsers/,
  'Admin must retain the all-consented-users listing workflow');
assert.match(admin, /adminReadUserData/,
  'Admin must retain the user-backup inspection workflow');
assert.match(functions, /exports\.adminListConsentedUsers\s*=\s*onCall/);
assert.match(functions, /exports\.adminReadUserData\s*=\s*onCall/);
assert.match(functions, /if\s*\(adminUid\s*!==\s*ADMIN_UID\)/,
  'Admin callable functions must retain the designated Admin UID check');
assert.match(rules, /match \/\{path=\*\*\}\/daily\/\{dayId\}/,
  'Existing Admin collection-group read rule must be preserved');
assert.match(rules, /allow read: if isAdmin\(\)/,
  'Admin-only daily analytics read must remain available');
assert.match(rules, /request\.auth\.uid == '1X8eXTwV5Aa1JX8EzgOYdbF7Gpr2'/,
  'The existing Admin UID must remain unchanged');

process.stdout.write('PASS Build #893 Admin dashboard capabilities are preserved\n');
process.stdout.write('PASS Admin user listing and encrypted-backup inspection callables remain available\n');
process.stdout.write('PASS Admin UID and collection-group analytics access are unchanged\n');
