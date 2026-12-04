#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'admin', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, '..', 'admin', 'sw.js'), 'utf8');
const functions = fs.readFileSync(path.join(__dirname, '..', 'functions', 'index.js'), 'utf8');

assert.equal((html.match(/<section\b/g) || []).length, (html.match(/<\/section>/g) || []).length,
  'Admin dashboard section elements must remain balanced');
assert.equal((html.match(/<h2 class="section-title">Cloud Analytics/g) || []).length, 1,
  'Cloud Analytics panel must appear exactly once');
assert.match(html, /id="syncChart"/, 'Cloud Analytics chart must remain present');
assert.match(html, /package\.json/, 'Release instructions must refer to package.json version');
assert.doesNotMatch(html, /v3\.5\.1/, 'Stale release tag example must not remain');
assert.match(sw, /salary-pro-admin-shell-v2/, 'Admin PWA shell cache must be versioned after shell changes');
assert.match(functions, /exports\.adminListConsentedUsers = onCall[\s\S]*?adminUid !== ADMIN_UID/,
  'Server must enforce admin UID for user listing');
assert.match(functions, /exports\.adminReadUserData = onCall[\s\S]*?adminUid !== ADMIN_UID/,
  'Server must enforce admin UID for private backup reads');

assert.match(functions, /function requireRecentAdminAuth\([\s\S]*?token\?\.auth_time[\s\S]*?maxAgeSeconds/,
  'Sensitive Admin reads must require a recent Firebase authentication session');
assert.match(functions, /exports\.adminReadUserData = onCall[\s\S]*?requireRecentAdminAuth\(request\)/,
  'Private user backup reads must enforce recent Admin authentication');

process.stdout.write('PASS Admin dashboard structure, release guidance, cache version and server authorization guards\n');
