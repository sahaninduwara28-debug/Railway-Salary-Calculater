#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');

const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const version=pkg.version;
assert.equal(version,pkg.version,'Sally UX candidate version must match package.json');
assert.ok(html.includes('meta name="application-version" content="'+version+'"'),'HTML version must match package.json');

/* V3.6.45 rerun: Chat-first responsive UI preserves the existing feature controls. */
const sallyStart=html.indexOf('<section id="sally"');
const sallyEnd=html.indexOf('\n<section id="paysheet"',sallyStart);
assert.ok(sallyStart>=0&&sallyEnd>sallyStart,'Sally section must exist');
const ui=html.slice(sallyStart,sallyEnd);
for(const id of ['sallyChatLog','sallyInput','sallySendBtn','sallyStopBtn','sallyMicBtn','sallyVoiceBtn','sallyClearBtn','sallyStatus','sallyCloudAiToggle','sallyResearchConsent','sallyAutoLearnToggle','sallyInternetLearning','sallyKnowledgeStatus','sallyVoiceStatus']){
 assert.ok(ui.includes('id="'+id+'"'),'Sally UI must preserve '+id);
}
const toolsIndex=ui.indexOf('sally-tools-panel');
assert.ok(toolsIndex>ui.indexOf('id="sallyChatLog"'),'Chat must appear before the collapsed tools section');
assert.ok(/<details class="card p-3 sally-tools-panel">/.test(ui),'Optional tools and privacy controls must remain available in a collapsible panel');
assert.ok(/prefers-reduced-motion:reduce/.test(html),'Sally animations must respect reduced-motion preference');
assert.ok(/#sally \.sally-chat-log/.test(html),'Responsive Sally chat styling must be present');
assert.ok(/<details class="sally-privacy-details">\s*<summary>Privacy &amp; AI mode<\/summary>/.test(ui),'The complete privacy disclosure must be available in a collapsed details panel');
assert.ok(/class="sally-privacy-note subtle text-xs mt-2">Your payroll records stay on this device/.test(ui),'The full privacy disclosure text must remain intact');

/* Cloud AI streams partial chunks, but retains the old SDK fallback and cancellation. */
const streamStart=html.indexOf('async function sallyGenerateStreamingReply(');
const streamEnd=html.indexOf('\nasync function sallySpeak',streamStart);
assert.ok(streamStart>=0&&streamEnd>streamStart,'Sally streaming helper must exist before speech helper');
const streamSource=html.slice(streamStart,streamEnd);
const streamContext={AbortController,Error,String};
vm.createContext(streamContext);
vm.runInContext(streamSource+'\nglobalThis.testStream=sallyGenerateStreamingReply;',streamContext);
(async()=>{
 const controller=new AbortController();
 const partial=[];
 const streamingModel={
  async generateContentStream(prompt,options){
   assert.equal(prompt,'hello');
   assert.equal(options.signal,controller.signal);
   return {
    stream:(async function*(){yield {text:()=> 'Fast '};yield {text:()=> 'reply'};})(),
    response:Promise.resolve({text:()=> 'Fast reply'})
   };
  }
 };
 const streamed=await streamContext.testStream(streamingModel,'hello',controller,text=>partial.push(text));
 assert.equal(streamed,'Fast reply');
 assert.deepEqual(partial,['Fast ','Fast reply']);
 const legacyController=new AbortController();
 const legacyModel={async generateContent(prompt,options){assert.equal(prompt,'legacy');assert.equal(options.signal,legacyController.signal);return {response:{text:()=> 'Legacy reply'}}}};
 const legacy=await streamContext.testStream(legacyModel,'legacy',legacyController,()=>{});
 assert.equal(legacy,'Legacy reply','Older compatible models must still use generateContent');
 const stopController=new AbortController();
 const stopModel={async generateContentStream(){return {stream:(async function*(){yield {text:()=> 'partial'};stopController.abort();yield {text:()=> 'must not appear'};})(),response:Promise.resolve({text:()=> 'partial'})}}};
 await assert.rejects(()=>streamContext.testStream(stopModel,'stop',stopController,()=>{}),e=>e&&e.name==='AbortError');
 console.log('PASS streaming returns progressive chunks and aggregated response');
 console.log('PASS older model objects retain non-streaming compatibility');
 console.log('PASS an aborted Sally stream stops consuming further chunks');

 /* Paysheet audit stays local and compares only explicitly saved fields. */
 const auditStart=html.indexOf('function sallyPaysheetAudit(q){');
 const auditEnd=html.indexOf('\nfunction sallyOTPaymentStatus(q){',auditStart);
 assert.ok(auditStart>=0&&auditEnd>auditStart,'Paysheet audit helper must exist');
 const auditContext={
  sallyMonthFromText:()=> '2026-11',
  state:{paysheets:[{month:'2026-11',values:{basic:40000,cola:5000,inc:2000,ot:3000,bata:1000,epf:4000,ded:2500,net:44500}}]},
  calc:()=>({base:40000,cola:5000,inc:2000,otPay:3000,bataPay:1000,epf:4000,configuredDeductions:1000,advance:1000,leaveCut:500,net:44500}),
  money:value=>'Rs '+Number(value).toFixed(0),
  sallyReply:(q,si,en)=>({si,en})
 };
 vm.createContext(auditContext);
 vm.runInContext(html.slice(auditStart,auditEnd)+'\nglobalThis.audit=sallyPaysheetAudit;',auditContext);
 const audit=auditContext.audit('paysheet audit');
 assert.match(audit.en,/Net salary/);
 assert.match(audit.en,/within Rs\. 1/);
 assert.match(audit.en,/Basic salary: paysheet Rs 40000/);
 assert.match(audit.en,/Verify against the official paysheet/);
 auditContext.state.paysheets=[];
 const noSheet=auditContext.audit('paysheet audit');
 assert.match(noSheet.en,/could not find a saved paysheet/i);
 console.log('PASS paysheet audit compares saved values locally and explains variance');
 console.log('PASS missing paysheet produces a safe save-first response');

 /* OT status is read-only and does not modify attendance or payment records. */
 const otHelpersStart=html.indexOf('function monthWithOffset(m,offset)');
const otHelpersEnd=html.indexOf('function calc(m=month())',otHelpersStart);
const payoutMonthStart=html.indexOf('function payoutMonthFor(m){');
const payoutMonthEnd=html.indexOf('\nfunction renderOTLedger(currentCalc=null){',payoutMonthStart);
const otStart=html.indexOf('function sallyOTPaymentStatus(q){');
const otEnd=html.indexOf('\nfunction sallyEntryType(q){',otStart);
assert.ok(otHelpersStart>=0&&otHelpersEnd>otHelpersStart,'Shared OT earned-month calculation helpers must exist');
assert.ok(payoutMonthStart>=0&&payoutMonthEnd>payoutMonthStart,'OT payout month helper must exist');
assert.ok(otStart>=0&&otEnd>otStart,'OT payout status helper must exist');
const otContext={
 window:{},
 sallyMonthFromText:()=> '2026-11',
 state:{entries:[{date:'2026-11-02',type:'ot',hours:2.5},{date:'2026-11-15',type:'ot',hours:1.5}],history:[],settings:{otDelay:1,otRate:1800},otLedger:{'2026-11':{paid:false}}},
 money:value=>'Rs '+Number(value).toFixed(0),
 sallyReply:(q,si,en)=>({si,en})
};
vm.createContext(otContext);
vm.runInContext(html.slice(otHelpersStart,otHelpersEnd)+'\n'+html.slice(payoutMonthStart,payoutMonthEnd)+'\n'+html.slice(otStart,otEnd)+'\nglobalThis.otStatus=sallyOTPaymentStatus;',otContext);
const ot=otContext.otStatus('OT payout status');
assert.match(ot.en,/Hours: 4\.00/);
assert.match(ot.en,/Estimated amount: Rs 7200/);
assert.match(ot.en,/Expected payout month: 2026-12/);
assert.match(ot.en,/Not marked as paid/);
assert.equal(otContext.state.otLedger['2026-11'].paid,false,'OT payout status must be read-only');
 assert.match(html,/sallyOTPaymentStatus\(query\)/);
 console.log('PASS OT payout status reports amount, hours and expected month without mutation');


 /* Sally intent dispatch must stop after Paysheet Audit / OT Payout Status. */
 const intentStart=html.indexOf('function sallyHandleMLIntent(query){');
 const intentEnd=html.indexOf('\nfunction sallyDailySummary(',intentStart);
 assert.ok(intentStart>=0&&intentEnd>intentStart,'Sally local capability dispatcher must exist');
 const intentContext={calls:[]};
 intentContext.sallyPaysheetAudit=()=>intentContext.calls.push('paysheet-audit');
 intentContext.sallyOTPaymentStatus=()=>intentContext.calls.push('ot-payout-status');
 vm.createContext(intentContext);
 vm.runInContext(html.slice(intentStart,intentEnd)+'\nglobalThis.testIntent=sallyHandleMLIntent;',intentContext);
 assert.equal(intentContext.testIntent('paysheet audit'),true,'Paysheet Audit must report the request handled');
 assert.deepEqual(intentContext.calls,['paysheet-audit'],'Paysheet Audit must not fall through into generic salary handling');
 assert.equal(intentContext.testIntent('OT payout status'),true,'OT Payout Status must report the request handled');
 assert.deepEqual(intentContext.calls,['paysheet-audit','ot-payout-status'],'OT Payout Status must not fall through into generic OT handling');
 console.log('PASS Paysheet Audit and OT Payout Status dispatch exactly once');

 /* App Check retry wait must stop promptly when the user presses Stop. */
 const retryStart=html.indexOf('async function retrySallyAppCheckForCloudAI(signal){');
 const retryEnd=html.indexOf('\nasync function saveFirebaseConfig()',retryStart);
 assert.ok(retryStart>=0&&retryEnd>retryStart,'Abortable App Check retry helper must exist');
 const retryContext={
  fbAppCheckReady:false,fbAppCheckError:'NETWORK_ERROR',
  isNativeCapacitor:()=>true,navigator:{onLine:true},
  sallyAppCheckRetryCooldownUntil:0,sallyAppCheckRetryBusy:false,lang:'en',
  sallySetStatus:()=>{},loadFirebase:async()=>false,
  window:{SalaryProDiagnostics:{record:()=>{},recordError:()=>{}}},
  setTimeout,clearTimeout
 };
 vm.createContext(retryContext);
 vm.runInContext(html.slice(retryStart,retryEnd)+'\nglobalThis.testRetry=retrySallyAppCheckForCloudAI;',retryContext);
 const retryController=new AbortController();
 const retryPending=retryContext.testRetry(retryController.signal);
 setTimeout(()=>retryController.abort(),10);
 const retryResult=await retryPending;
 assert.equal(retryResult,false,'An aborted App Check retry must not be treated as a successful secure connection');
 assert.equal(retryContext.sallyAppCheckRetryBusy,false,'The shared retry lock must always be released');
 console.log('PASS Stop cancels pending App Check retry without bypassing App Check');

 /* Cloud request progress controls must be visible before an App Check wait. */
 const progressCloudStart=html.indexOf('async function sallyAskCloudAI(question,researchContext=null){');
 const progressCloudEnd=html.indexOf('\n// ===== Sally Hybrid ML V1',progressCloudStart);
 const progressCloudSource=html.slice(progressCloudStart,progressCloudEnd);
 const progressIndex=progressCloudSource.indexOf('streamTarget=sallyCreateStreamingMessage()');
 const stopIndex=progressCloudSource.indexOf("stopButton.classList.remove('hidden')");
 const appCheckIndex=progressCloudSource.indexOf('retrySallyAppCheckForCloudAI(controller.signal)');
 assert.ok(progressIndex>=0&&stopIndex>progressIndex&&appCheckIndex>stopIndex,'Thinking bubble and Stop control must appear before the App Check retry wait');
 assert.ok(progressCloudSource.includes("sally.cloud.app_check.completed"),'App Check wait duration must be observable in diagnostics');
 assert.ok(progressCloudSource.includes('sallyCloudQuestionIsPrivate(question)'),'Cloud questions must remain screened before App Check / Gemini calls');
 assert.ok(progressCloudSource.includes('if(!fbAppCheckReady)'),'App Check enforcement must remain mandatory');
  assert.ok(html.includes('sallyActiveStreamTarget=streamTarget'),'The active streaming bubble must be registered for immediate Stop cleanup');
  assert.ok(html.includes('if(sallyActiveStreamTarget===streamTarget)sallyActiveStreamTarget=null'),'The active streaming bubble reference must be cleared after every request');
 console.log('PASS Cloud progress/Stop controls appear before secure connection waits');

 /* Security and existing capabilities remain in their original guarded paths. */
 const cloudStart=html.indexOf('async function sallyAskCloudAI(question,researchContext=null){');
 const cloudEnd=html.indexOf('\n// ===== Sally Hybrid ML V1',cloudStart);
 const cloud=html.slice(cloudStart,cloudEnd);
 assert.ok(cloud.includes('sallyCloudQuestionIsPrivate(question)'),'Cloud questions must still pass the personal-data filter');
 assert.ok(cloud.includes('if(!fbAppCheckReady)'),'Firebase App Check must remain mandatory');
 assert.ok(cloud.includes('retrySallyAppCheckForCloudAI(controller.signal)'),'Transient App Check recovery must remain active');
 assert.ok(cloud.includes('_sallyGeminiFallbackModel'),'Flash Lite fallback must remain available');
 assert.ok(html.includes('async function sallyGenerateStreamingReply(')&&html.includes('generateContentStream'),'Gemini replies must use streaming where supported');
 assert.ok(!cloud.includes('salaryProUltimate')&&!cloud.includes('state.entries'),'No local payroll records may be added to a cloud AI prompt');
 assert.ok(html.includes('function sallyResearchOnline(query)'),'Internet research must remain available');
 assert.ok(html.includes('function sallyMLSalaryForecast(q)'),'On-device salary forecasting must remain available');
 assert.ok(html.includes('function sallyShowActionPreview(action)'),'Confirmation-first local actions must remain available');
 console.log('PASS App Check, privacy screening, fallback, learning and confirmation-first actions remain protected');
 console.log('PASS Sally V3.6.41 experience regression suite completed');
})().catch(error=>{console.error(error);process.exitCode=1;});
