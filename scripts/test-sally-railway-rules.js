#!/usr/bin/env node
// Regression tests for Sally's official Sri Lanka Railway salary, OT and leave research.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const start = html.indexOf('const SALLY_RAILWAY_RULE_SOURCES=');
const end = html.indexOf('async function sallyResearchRailwayRules(query)', start);
assert.ok(start >= 0 && end > start, 'Railway source registry and helpers must exist');

const context = { URL, Object, String, RegExp, Math, Date, AbortController, setTimeout, clearTimeout };
vm.createContext(context);
vm.runInContext(
  html.slice(start, end) +
  '\nglobalThis.rulesIntent=sallyRailwayRulesIntent;' +
  '\nglobalThis.rulesSafe=sallyOfficialRulesQuestionIsSafe;' +
  '\nglobalThis.sourcesFor=sallyRailwaySourcesForQuestion;' +
  '\nglobalThis.readerUrl=sallyRailwayReaderUrl;' +
  '\nglobalThis.selectExcerpt=sallySelectRailwayExcerpt;',
  context
);

const sourceIds = context.sourcesFor('Sri Lanka Railway salary overtime and leave rules').map(x => x.id);
assert.deepEqual(Array.from(sourceIds), [
  'railway-admin', 'railway-dept-circulars', 'railway-dept-notices',
  'establishments-code', 'pubad-establishments-updates', 'pa-circular-10-2025'
]);

assert.equal(context.rulesIntent('Sri Lanka Railway overtime rules'), true);
assert.equal(context.rulesIntent('Railway leave rules'), true);
assert.equal(context.rulesIntent('What are the casual leave entitlements?'), true);
assert.equal(context.rulesIntent('How many casual leave days do I have?'), false);
assert.equal(context.rulesIntent('My salary this month'), false);
assert.equal(context.rulesIntent('Railway OT in October'), false);
assert.equal(context.rulesIntent('How is Railway OT calculated?'), true);
assert.equal(context.rulesIntent('Railway salary scale and annual leave rules'), true);

assert.equal(context.rulesSafe('What overtime rates are specified for Sri Lanka Railways?'), true);
assert.equal(context.rulesSafe('What is my railway salary?'), false);
assert.equal(context.rulesSafe('My Railway leave balance is 12 days'), false);
assert.equal(context.rulesSafe('Railway salary for employee 123456'), false);
assert.equal(context.rulesSafe('Railway salary for NIC 200112345678'), false);
assert.equal(context.rulesSafe('Railway OT rate Rs. 2,500'), false);
assert.equal(context.rulesSafe('Railway salary rules 2025'), true);

const leaveIds = context.sourcesFor('Railway leave rules').map(x => x.id);
assert.deepEqual(Array.from(leaveIds), ['railway-admin', 'railway-dept-circulars', 'railway-dept-notices', 'establishments-code', 'pubad-establishments-updates']);
const salaryIds = context.sourcesFor('Railway salary revision rules').map(x => x.id);
assert.ok(salaryIds.includes('pa-circular-10-2025'));
assert.ok(salaryIds.includes('pubad-establishments-updates'));
const overtimeIds = context.sourcesFor('Railway overtime rate rules').map(x => x.id);
assert.ok(overtimeIds.includes('establishments-code'));
assert.ok(overtimeIds.includes('pa-circular-10-2025'));
assert.ok(overtimeIds.includes('pubad-establishments-updates'));

const source = context.sourcesFor('Railway overtime rules').find(x => x.id === 'railway-dept-circulars');
assert.match(context.readerUrl(source), /^https:\/\/r\.jina\.ai\/https:\/\/railway\.gov\.lk\//);
assert.throws(() => context.readerUrl({...source, url:'https://example.com/fake'}), /Unapproved research source/);
assert.throws(() => context.readerUrl({...source, id:'fake'}), /Unapproved research source/);

const sample = 'Front matter and general information.\nChapter VIII Overtime and Holiday Pay\nOvertime pay is calculated according to the approved rate.\nSection 6.2 details overtime eligibility.\nEnd matter.';
const excerpt = context.selectExcerpt(sample, 'Railway overtime rules', source);
assert.match(excerpt, /Overtime/i);
assert.match(excerpt, /6\.2/);

assert.match(html, /salaryProSallyRailwayResearchConsentV1/);
assert.match(html, /id="sallyResearchConsent" type="checkbox"/);
assert.match(html, /https:\/\/r\.jina\.ai\//);
assert.match(html, /sallyFetchRailwayOfficialSource/);
assert.match(html, /sallyRenderRailwayRuleSources/);
assert.match(html, /sallyAskCloudAI\(query,\{type:'railway-official-rules',sources:accepted\}\)/);
assert.match(html, /if\(!isOfficialRulesResearch&&sallyCloudQuestionIsPrivate\(question\)\)/);
assert.match(html, /Do not apply general public-service provisions to all Railway employees without evidence/);
assert.match(html, /No Salary Pro records are attached/);
assert.match(html, /Establishments Code amendments and circulars index/);
assert.match(html, /Sri Lanka Railways — Departmental Circulars/);
assert.match(html, /Sri Lanka Railways — Departmental Notices/);
assert.match(html, /Itemid=150&catid=19/);
assert.match(html, /item.sourceType==='railway-official'/);

const router = html.indexOf('if(sallyKnowledgeIntent(query))return;');
const monthlyHandler = html.indexOf('if(sallyHandleMLIntent(query))return;');
assert.ok(router >= 0 && monthlyHandler > router, 'Policy research intent must be routed before local monthly handlers');

process.stdout.write('PASS official source allowlist and category selection\n');
process.stdout.write('PASS privacy guards block personal identifiers and money amounts\n');
process.stdout.write('PASS official source reader only accepts approved URLs\n');
process.stdout.write('PASS relevant excerpts, citations, consent and Cloud-AI separation\n');
process.stdout.write('PASS research router runs before app payroll handlers\n');
process.stdout.write('All Sally Railway rules research regression tests passed.\n');
