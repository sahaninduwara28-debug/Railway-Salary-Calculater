#!/usr/bin/env node
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const admin=fs.readFileSync(path.join(root,'admin','index.html'),'utf8');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const prepare=fs.readFileSync(path.join(root,'scripts','prepare-android-firebase.py'),'utf8');

assert.ok(html.includes('id="settingsPage-updates"'),'App Updates settings subpage must exist');
assert.ok(html.includes('data-settings-key="updates"'),'App Updates must be discoverable from Settings');
assert.ok(html.includes("if(key==='updates')checkForAppUpdates(false)"),'Opening the update page must trigger a release check');
assert.ok(html.includes('/releases/latest'),'App must read the public latest GitHub release');
assert.ok(html.includes("asset=>/\\.apk$/i.test") && html.includes('trustedReleaseUrl(asset.browser_download_url)'),'Only trusted APK release assets may be downloaded');
assert.ok(admin.includes('/releases/new'),'Admin PWA must provide a GitHub Release publisher shortcut');
assert.ok(admin.includes('refreshReleaseBtn'),'Admin PWA must expose a release status refresh control');
assert.ok(prepare.includes('version_code = major * 1000000 + minor * 1000 + patch'),'Android versionCode must increase with package version');
const appVersion=html.match(/<meta name="application-version" content="([^"]+)"/)?.[1];
assert.equal(appVersion,pkg.version,'HTML app version and package.json version must match');

const start=html.indexOf('const SALARY_PRO_RELEASE_API=');
const end=html.indexOf('function buildSettings(){',start);
assert(start>=0 && end>start,'App update checker functions must exist before buildSettings');
const context={URL,Date};
context.globalThis=context;
vm.createContext(context);
vm.runInContext(html.slice(start,end)+'\nglobalThis.__updateTest={parse:parseAppVersion,compare:compareAppVersions};',context);
assert.equal(context.__updateTest.compare('3.5.1','3.5.0'),1);
assert.equal(context.__updateTest.compare('3.6.0','3.5.1'),1);
assert.equal(context.__updateTest.compare('3.5.1','3.5.1'),0);
assert.equal(context.__updateTest.compare('3.5.0','3.5.1'),-1);
assert.equal(context.__updateTest.compare('3.5.1-beta.1','3.5.1'),-1);
assert.equal(context.__updateTest.parse('release-latest'),null);
process.stdout.write('PASS Settings App Updates page and release lookup wiring\n');
process.stdout.write('PASS GitHub latest-release and trusted APK asset filtering\n');
process.stdout.write('PASS Admin release status and publisher shortcut\n');
process.stdout.write('PASS semantic version comparison and Android version synchronization\n');
