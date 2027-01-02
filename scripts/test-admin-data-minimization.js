#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');

const root=path.join(__dirname,'..');
const functions=fs.readFileSync(path.join(root,'functions','index.js'),'utf8');
const admin=fs.readFileSync(path.join(root,'admin','index.html'),'utf8');
const app=fs.readFileSync(path.join(root,'www','index.html'),'utf8');

const start=functions.indexOf('exports.adminListConsentedUsers = onCall(async (request) => {');
const end=functions.indexOf('const SALARY_STATUS_FCM_TOPIC',start);
assert.ok(start>=0&&end>start,'adminListConsentedUsers must exist');
const list=functions.slice(start,end);

assert.ok(list.includes('hasValidCloudConsent(document.data(), document.id)'),'Only users with matching consent may enter the directory');
assert.ok(list.includes('profileSummary:'),'Directory may include only the small profile summary required by the UI');
assert.ok(list.includes('summary:'),'Directory must expose aggregate counts rather than raw record arrays');
assert.ok(list.includes('encrypted: record.dataEncrypted === true'),'Directory may expose only the small encryption marker');
assert.ok(list.includes(".select("),'Directory must use Firestore field projection.');
assert.ok(list.includes("'dataEncrypted'"),'Directory projection must include the encryption marker.');
assert.ok(list.includes("'adminSummary'"),'Directory projection must use the count-only Admin summary.');
assert.doesNotMatch(list,/\.select\([\s\S]*?'encryptedBackup'/,'Directory query must never fetch the encrypted backup payload.');
assert.ok(list.includes("'state.profile.phone'"),'Admin directory must retain the previously available phone field.');
assert.ok(list.includes("'state.entries'") && list.includes("'state.paysheets'") && list.includes("'state.history'"),
  'Legacy records must retain their existing Admin summary counters.');
assert.ok(list.includes('phone: typeof profile.phone'), 'Directory metadata must continue to expose phone for Admin export.');
assert.ok(admin.includes('profileOf(u).phone||""'), 'Admin CSV export must retain the phone column.');
assert.ok(app.includes('function buildAdminSummary(source=state)'),'The app must calculate a count-only Admin summary during local sync.');
assert.ok((app.match(/adminSummary:buildAdminSummary\(state\)/g)||[]).length>=4,'Every encrypted/plaintext cloud write path must include Admin summary metadata.');
assert.doesNotMatch(list,/\.\.\.document\.data\(\)/,'Directory must not spread the complete Firestore document');
assert.doesNotMatch(list,/encryptedBackup:\s*record\.encryptedBackup/,'Directory must never return encrypted backup payloads');
assert.doesNotMatch(list,/entries:\s*entries\s*,|paysheets:\s*paysheets\s*,|history:\s*history\s*,/,'Directory must not return raw attendance, paysheet or history arrays');
assert.ok(list.includes("action: 'list_consented_users_metadata'"),'Directory listing must leave an explicit audit record');

const selectStart=admin.indexOf('async function selectUser(uid){');
const selectEnd=admin.indexOf('\nfunction renderDetails(){',selectStart);
assert.ok(selectStart>=0&&selectEnd>selectStart,'Admin user selection handler must exist');
const select=admin.slice(selectStart,selectEnd);
assert.ok(select.includes('adminReadUserData'),'Full data must be fetched through the consent-checking callable');
assert.ok(select.includes('selectedUser._decryptedState=result.data.state||{}'),'Full data is kept only on the explicitly selected user');
assert.ok(select.includes('if(!selectedUser||selectedUser._detailsLoaded||selectedUser._loading)return;'),'Repeated selection must not trigger duplicate reads');
assert.ok(admin.includes('u.profileSummary?.name'),'Directory UI must use the limited name summary');
assert.ok(admin.includes('u.summary?.entries'),'Dashboard stats must use aggregate counts before a record is opened');

process.stdout.write('PASS Admin directory returns minimal consented-user metadata only\\n');
process.stdout.write('PASS Full user data is fetched only after explicit selection through the audited callable\\n');
