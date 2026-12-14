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
assert.equal(version,'3.6.35','Sally cloud diagnostics candidate version must be 3.6.35');
assert.ok(html.includes('meta name="application-version" content="'+version+'"'),'HTML version must match package.json');

/* Chat-first responsive UI preserves the existing feature controls. */
const sallyStart=html.indexOf('<section id="sally"');
const sallyEnd=html.indexOf('\n<section id="paysheet"',sallyStart);
assert.ok(sallyStart>=0&&sallyEnd>sallyStart,'Sally section must exist');
const ui=html.slice(sallyStart,sallyEnd);
for(const id of ['sallyChatLog','sallyInput','sallySendBtn','sallyStopBtn','sallyMicBtn','sallyVoiceBtn','sallyClearBtn','sallyStatus','sallyCloudAiToggle','sallyResearchConsent','sallyInternetLearning','sallyKnowledgeStatus','sallyVoiceStatus']){
 assert.ok(ui.includes('id="'+id+'"'),'Sally UI must preserve '+id);
}
const toolsIndex=ui.indexOf('sally-tools-panel');
assert.ok(toolsIndex>ui.indexOf('id="sallyChatLog"'),'Chat must appear before the collapsed tools section');
assert.ok(/<details class="card p-3 sally-tools-panel">/.test(ui),'Optional tools and privacy controls must remain available in a collapsible panel');
assert.ok(/prefers-reduced-motion:reduce/.test(html),'Sally animations must respect reduced-motion preference');
assert.ok(/#sally \.sally-chat-log/.test(html),'Responsive Sally chat styling must be present');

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
 const otStart=html.indexOf('function sallyOTPaymentStatus(q){');
 const otEnd=html.indexOf('\nfunction sallyEntryType(q){',otStart);
 assert.ok(otStart>=0&&otEnd>otStart,'OT payout status helper must exist');
 const otContext={
  sallyMonthFromText:()=> '2026-11',
  state:{entries:[{date:'2026-11-02',type:'ot',hours:2.5},{date:'2026-11-15',type:'ot',hours:1.5}],otLedger:{'2026-11':{paid:false}}},
  calc:()=>({otPay:7200}),
  payoutMonthFor:()=> '2026-12',
  money:value=>'Rs '+Number(value).toFixed(0),
  sallyReply:(q,si,en)=>({si,en})
 };
 vm.createContext(otContext);
 vm.runInContext(html.slice(otStart,otEnd)+'\nglobalThis.otStatus=sallyOTPaymentStatus;',otContext);
 const ot=otContext.otStatus('OT payout status');
 assert.match(ot.en,/Hours: 4\.00/);
 assert.match(ot.en,/Estimated amount: Rs 7200/);
 assert.match(ot.en,/Not marked as paid/);
 assert.equal(otContext.state.otLedger['2026-11'].paid,false,'OT payout status must be read-only');
 assert.match(html,/sallyOTPaymentStatus\(query\)/);
 console.log('PASS OT payout status reports amount, hours and expected month without mutation');

 /* Security and existing capabilities remain in their original guarded paths. */
 const cloudStart=html.indexOf('async function sallyAskCloudAI(question){');
 const cloudEnd=html.indexOf('\n// ===== Sally Hybrid ML V1',cloudStart);
 const cloud=html.slice(cloudStart,cloudEnd);
 assert.ok(cloud.includes('sallyCloudQuestionIsPrivate(question)'),'Cloud questions must still pass the personal-data filter');
 assert.ok(cloud.includes('if(!fbAppCheckReady)'),'Firebase App Check must remain mandatory');
 assert.ok(cloud.includes('retrySallyAppCheckForCloudAI()'),'Transient App Check recovery must remain active');
 assert.ok(cloud.includes('_sallyGeminiFallbackModel'),'Flash Lite fallback must remain available');
 assert.ok(html.includes('async function sallyGenerateStreamingReply(')&&html.includes('generateContentStream'),'Gemini replies must use streaming where supported');
 assert.ok(!cloud.includes('salaryProUltimate')&&!cloud.includes('state.entries'),'No local payroll records may be added to a cloud AI prompt');
 assert.ok(html.includes('function sallyResearchOnline(query)'),'Internet research must remain available');
 assert.ok(html.includes('function sallyMLSalaryForecast(q)'),'On-device salary forecasting must remain available');
 assert.ok(html.includes('function sallyShowActionPreview(action)'),'Confirmation-first local actions must remain available');
 console.log('PASS App Check, privacy screening, fallback, learning and confirmation-first actions remain protected');
 console.log('PASS Sally V3.6.35 experience regression suite completed');
})().catch(error=>{console.error(error);process.exitCode=1;});
