#!/usr/bin/env node
// V3.6.44 regression tests for Sally's opt-in official-source automatic learning.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const lazy=fs.readFileSync(path.join(root,'www','salary-pro-lazy-loader.js'),'utf8');
const sw=fs.readFileSync(path.join(root,'www','sw.js'),'utf8');
const js=fs.readFileSync(path.join(root,'www','sally-auto-learning.js'),'utf8');
require('node:child_process').execFileSync(process.execPath,['--check',path.join(root,'www','sally-auto-learning.js')],{stdio:'pipe'});

assert.match(html,/<input id="sallyAutoLearnToggle" type="checkbox"[^>]*disabled/,'automatic learning must be opt-in and disabled by default');
assert.ok(!html.includes('<script src="./sally-auto-learning.js"></script>'),'auto-learning must not execute during app startup');
assert.ok(lazy.includes("sallyAutoLearning:'./sally-auto-learning.js'") && lazy.includes("if(id==='sally')return load('sally')"),'auto-learning must load when Sally is first opened');
assert.ok(sw.includes("'./sally-auto-learning.js'"),'auto-learning must remain available in the offline app shell');
assert.match(html,/sallyRefreshOfficialKnowledge\(\{force:true\}\)/,'user must be able to manually start a refresh');
assert.match(html,/salaryProSallyResearchConsent/,'official research must retain explicit research consent');
assert.match(html,/salaryProSallyRailwayResearchConsentV1/,'Railway research must retain its second consent gate');

assert.match(js,/salaryProSallyAutoLearningV1/,'auto-learning preference must be stored locally');
assert.match(js,/activeAutoController=null/,'automatic refresh controller must be declared before use');
assert.ok(js.includes('activeAutoController?.abort()'),'turning off automatic updates must cancel an active download');
assert.ok(js.includes('activeResearchController?.abort()'),'revoking research consent must cancel active manual research');
assert.match(html,/id="sallyResearchConsentHint"/,'research consent hint must reflect the actual saved state');
assert.match(html,/id="sallyAutoLearnHint"/,'automatic learning hint must reflect the actual saved state');
assert.match(js,/salaryProSallyAutoLearningLastSuccessV1/,'last successful update time must be stored');
assert.match(js,/24\s*\*\s*60\s*\*\s*60\s*\*\s*1000/,'automatic updates should be limited to about once every 24 hours');
assert.match(js,/6\s*\*\s*60\s*\*\s*60\s*\*\s*1000/,'failed updates need a retry backoff');
assert.match(js,/X-Respond-With['"]\s*:\s*['"]markdown/,'Reader requests must use current markdown response header');
assert.doesNotMatch(js,/X-Return-Format/,'obsolete Reader response header must not be used');
assert.match(js,/fetchLimited\(sources,query,controller\.signal,2\)/,'source downloads must be concurrency-limited');
assert.match(js,/attempt<2/,'transient source failures should be retried once');
assert.match(js,/document\.addEventListener\('visibilitychange'/,'refresh should run after app returns to foreground');
assert.match(js,/window\.addEventListener\('online'/,'refresh should retry when connectivity returns');
assert.match(js,/setInterval\(maybeRefresh,6\s*\*\s*60\s*\*\s*60\s*\*\s*1000\)/,'active sessions should periodically check whether a refresh is due');
assert.match(js,/findSavedForQuestion\(query\)/,'questions must look up saved official knowledge before network retrieval');
const researchBlock=js.slice(js.indexOf('async function research(query){'),js.indexOf('function init(){'));
assert.ok(researchBlock.indexOf('sallyOfficialRulesQuestionIsSafe(query)')<researchBlock.indexOf('findSavedForQuestion(query)'),'personal data must be screened before cached memory can reach Cloud AI');
assert.match(js,/useSaved\(query,saved\)/,'saved source knowledge must be reused for answers');
assert.match(js,/history\.unshift\(/,'previous versions must be retained when source contents change');
assert.match(js,/sourceType!=='railway-official'.*originalSaveKnowledge/s,'general knowledge saves must keep using the original saver');
assert.match(js,/function clearKnowledgeWithAutoOff\(\)/,'clearing memory must use a non-recursive handler');
assert.match(js,/Clear all Sally knowledge notes saved on this device/,'clearing memory must ask for confirmation');
assert.match(js,/SALLY_KNOWLEDGE_KEY,AUTO_KEY,LAST_SUCCESS_KEY,LAST_ATTEMPT_KEY/,'clearing knowledge must also remove auto-learning metadata');
assert.match(js,/activeAutoController\?\.abort\(\)/,'turning off consent must cancel an active automatic download');
assert.match(js,/if\(failed===0\)localStorage\.setItem\(LAST_SUCCESS_KEY,done\)/,'partial updates must not be reported as fully successful');
assert.match(js,/activeResearchController\?\.abort\(\)/,'Stop must cancel an active research fetch');
assert.match(js,/SALLY_RAILWAY_RULE_SOURCES/,'only the existing approved official source list can be refreshed');
assert.match(js,/navigator\.onLine===false/,'offline mode must not start network refreshes');
assert.match(js,/No Salary Pro records are sent/,'UI must disclose that personal records are not sent');
assert.match(js,/last successful update:/,'UI must show the most recent successful update');

process.stdout.write('PASS opt-in controls and consent gates\n');
process.stdout.write('PASS 24-hour schedule, backoff, online and foreground triggers\n');
process.stdout.write('PASS current Reader header, retry and limited concurrency\n');
process.stdout.write('PASS source-version history and cache-first reuse\n');
process.stdout.write('PASS stop control, privacy boundaries and memory clear\n');
process.stdout.write('All Sally auto-learning regression tests passed.\n');
