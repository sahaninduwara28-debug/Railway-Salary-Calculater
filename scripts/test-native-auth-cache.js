#!/usr/bin/env node
// Regression test for stale WebView service-worker cache hiding the bundled auth bridge.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const sw=fs.readFileSync(path.join(root,'www','sw.js'),'utf8');
const bridge=fs.readFileSync(path.join(root,'www','native-auth.js'),'utf8');
const src=fs.readFileSync(path.join(root,'src','native-auth.js'),'utf8');
assert.equal((html.match(/<script src=["']\\.\\/native-auth\\.js/g)||[]).length,1,'index.html must include exactly one native auth bridge script');
assert.match(html,/<script src=["']\.\/native-auth\.js\?v=354["']><\/script>/,'index.html must load versioned native bridge');
assert.match(sw,/salary-pro-v3-5-auth-test-354/,'service-worker cache name must change for auth test');
assert.match(sw,/\.\/native-auth\.js\?v=354/,'service worker shell must precache versioned bridge');
assert.match(src,/from ['"]@capacitor-firebase\/authentication['"]/,'native bridge source must import Firebase Authentication');
assert.match(bridge,/FirebaseAuthentication/,'bundled bridge must include FirebaseAuthentication export');
assert.match(html,/return window\.FirebaseAuthentication\|\|null/,'login path must read the loaded native plugin');
process.stdout.write('PASS native Firebase auth bridge is bundled and loaded with a versioned URL\n');
process.stdout.write('PASS service-worker cache is invalidated and precaches the versioned bridge\n');
