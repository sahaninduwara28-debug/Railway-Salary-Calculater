'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const nav = fs.readFileSync(path.join(root, 'www', 'app-navigation.js'), 'utf8');
const runtime = fs.readFileSync(path.join(root, 'src', 'sally-e5-runtime.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'www', 'sw.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

assert.match(html, /async function sallyPrepareE5Model\(options=\{\}\)/);
assert.match(html, /if\(sallyE5PreparationPromise\)return sallyE5PreparationPromise/);
assert.match(html, /function sallyOnPageActivated\(\)/);
assert.match(html, /sallyPrepareE5Model\(\{automatic:true\}\)/);
assert.match(nav, /if\(id==='sally'\)scheduleSallyAutoStart\(\)/);
assert.match(nav, /document\.addEventListener\('visibilitychange'/);
assert.match(nav, /new MutationObserver/);
assert.match(runtime, /isReady\(\)\s*\{\s*return !!extractorInstance;/);
assert.match(html, /window\.SalaryProOfflineSallyReady=true/);
assert.match(html, /window\.SalaryProOfflineSallyReady=false/);
assert.match(html, /async function sallyFindRelevantOfflineKnowledge\(query\)/);
assert.match(html, /runtime\.search\(query,documents\)/);
assert.match(html, /sallyKnowledgeRead\(\)\.slice\(0,32\)/);
assert.match(html, /function sallyRenderOfflineKnowledgeMatches/);
assert.match(html, /Open original source/);
assert.match(html, /These are retrieved source excerpts, not a generated legal or payroll decision/);
assert.match(html, /I could not retrieve a matching saved source note right now/);
const retrieval = html.match(/async function sallyFindRelevantOfflineKnowledge\(query\)\{[\s\S]*?\n\}/)?.[0] || '';
assert.ok(retrieval);
assert.doesNotMatch(retrieval, /state\.entries|state\.history|state\.profile/,
  'E5 knowledge retrieval must not inspect private Salary Pro records.');
assert.doesNotMatch(html, /SALLY_E5_DEMO_PASSAGES/);
assert.match(html, /Search saved notes · සුරැකි සටහන් සොයන්න/);
assert.match(html, /On Android, Offline Sally starts automatically/);
assert.match(html, /sallyE5PrepareBtn" class="btn w-full hidden/);
assert.match(html, /Technical details · තාක්ෂණික තොරතුරු/);
assert.match(html, /what(?:'s| is) your name|who are you/);
// Execute the local intent matcher against the video wording and language variants.
const intentStart=html.indexOf('function sallyNormalizeLocalIntent(query){');
const intentEnd=html.indexOf('async function sallyHandleMessage(q){',intentStart);
assert.ok(intentStart>=0&&intentEnd>intentStart);
const intentSandbox={};
require('node:vm').runInNewContext(html.slice(intentStart,intentEnd)+';globalThis.match=sallyLocalConversationIntent;',intentSandbox);
for(const phrase of ['Hi whats your name',"hi, what's your name?",'Hello, who are you?','What is your name?','ඔයාගේ නම මොකක්ද?','ඔබ කවුද?']){
 assert.equal(intentSandbox.match(phrase),'identity','Identity query must stay local: '+phrase);
}
for(const phrase of ['Hi','Hello!','hello there','ආයුබෝවන්','හෙලෝ!'])assert.equal(intentSandbox.match(phrase),'greeting');
for(const phrase of ['How are you?','hi how are you'])assert.equal(intentSandbox.match(phrase),'small_talk');
assert.equal(intentSandbox.match('How do I apply for annual leave?'),'');
const handleStart=html.indexOf('async function sallyHandleMessage(q){');
const handleEnd=html.indexOf('async function sallySend(){',handleStart);
const handleBody=html.slice(handleStart,handleEnd);
assert.ok(handleBody.indexOf('sallyLocalConversationIntent(query)')<handleBody.indexOf('sallyAnswerOfflineFallback(query'),
 'Local intents must be routed before E5 fallback.');
assert.match(html,/SALLY_E5_MAX_SAVED_DOCUMENTS=8/);
assert.match(html,/SALLY_E5_MAX_DOCUMENT_CHARS=700/);
assert.match(html,/SALLY_E5_MIN_SIMILARITY=0\.42/);
assert.match(html,/SALLY_E5_MIN_MARGIN=0\.025/);
assert.match(html,/sally\.offline\.search\.ranked/);
assert.match(html,/preview\.slice\(0,480\)/);

assert.match(html, /sally\.offline\.local_faq\.answered/);
assert.match(html, /OFFLINE_SALLY_SEARCH_TIMEOUT_MS=30000/);
assert.match(html, /sallyFindRelevantOfflineKnowledgeWithTimeout/);
assert.match(html, /Promise\.race/);
assert.match(html, /OfflineSearchTimeoutError/);
assert.match(html, /sally\.offline\.search\.failed/);
assert.match(html, /sally\.network\.offline/);
assert.match(html, /sally\.network\.online/);
assert.match(html, /sally\.message\.started/);
assert.match(html, /sally\.message\.completed/);
assert.match(html, /sally\.message\.failed/);
const sendBody=html.match(/async function sallySend\(\)\{[\s\S]*?\n\}/)?.[0]||'';
assert.match(sendBody,/finally\{sallyBusy=false;if\(send\)send\.disabled=false;\}/);
assert.doesNotMatch(html, /async async function sallySend\(\)/, 'Sally Send handler must have one async modifier.');

assert.match(html, /Advanced diagnostics & experimental AI/);
assert.ok(html.indexOf('id="sallyGeminiNanoCard"')>html.indexOf('sally-advanced-diagnostics'));
assert.ok(html.indexOf('id="sallyOnnxRuntimeCard"')>html.indexOf('sally-advanced-diagnostics'));
assert.match(sw, /salary-pro-v3-6-shell-48-saved-profile-photo-optional/);
assert.match(sw, /salary-pro-e5-runtime-v4\.3\.7-auto-offline-chat/);
assert.equal(pkg.scripts['test:sally-offline-assistant-ux'], 'node scripts/test-sally-offline-assistant-ux.js');
console.log('PASS automatic offline preparation on Sally tab entry and foreground/unlock lifecycle.');
console.log('PASS shared preparation promise prevents duplicate model loads.');
console.log('PASS cloud failure and offline queries use locally saved source notes with E5.');
console.log('PASS source snippets are clearly labelled as retrieval, not generated legal advice.');
console.log('PASS E5 knowledge search excludes salary/attendance/leave app records and synthetic demo passages.');
console.log('PASS technical diagnostics are collapsed behind an advanced disclosure.');
