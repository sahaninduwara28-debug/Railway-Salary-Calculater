#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');

const html=fs.readFileSync(path.join(__dirname,'..','www','index.html'),'utf8');
const streamStart=html.indexOf('async function sallyGenerateStreamingReply(');
const streamEnd=html.indexOf('\nasync function sallySpeak',streamStart);
const retryStart=html.indexOf('function sallyIsRetryableGeminiError(error){');
const cloudStart=html.indexOf('async function sallyAskCloudAI(question){',retryStart);
const cloudEnd=html.indexOf('\n// ===== Sally Hybrid ML V1',cloudStart);
assert.ok(streamStart>=0&&streamEnd>streamStart,'Real Firebase AI streaming helper must exist');
assert.ok(retryStart>=0&&cloudStart>retryStart&&cloudEnd>cloudStart,'Retry classification and cloud request code must exist');

const source=[
 html.slice(streamStart,streamEnd),
 html.slice(retryStart,cloudEnd)
].join('\n');

const events=[],statuses=[],messages=[];
const stopButton={classList:{remove(){},add(){}}};
const primaryError=new Error('Service temporarily unavailable');
primaryError.code='503';
const primaryModel={async generateContentStream(){throw primaryError;}};
const fallbackModel={
 async generateContentStream(prompt,options){
  assert.equal(prompt,'Give me a general science fact');
  assert.ok(options.signal instanceof AbortSignal);
  return {
   stream:(async function*(){yield {text:()=> 'Water expands when it freezes.'};})(),
   response:Promise.resolve({text:()=> 'Water expands when it freezes.'})
  };
 }
};
const context={
 AbortController,AbortSignal,Date,Error,String,console,
 SALLY_GEMINI_MODEL:'gemini-3.8-flash',
 SALLY_GEMINI_FALLBACK_MODEL:'gemini-3.5-flash-lite',
 SALLY_GEMINI_PRIMARY_TIMEOUT_MS:10000,
 SALLY_GEMINI_FALLBACK_TIMEOUT_MS:8000,
 sallyRequestId:7,sallyRequestController:null,user:{uid:'test-user'},fbAppCheckReady:true,fbAppCheckError:'',recordSallyGeminiUsage:async()=>Promise.resolve(),
 navigator:{onLine:true},
 document:{getElementById:id=>id==='sallyStopBtn'?stopButton:null},
 window:{
  _sallyGeminiModel:primaryModel,
  _sallyGeminiFallbackModel:fallbackModel,
  SalaryProDiagnostics:{
   record:(level,event,details)=>events.push({level,event,details}),
   recordError:(event,error,details)=>events.push({level:'error',event,details:{...details,errorName:error?.name}})
  }
 },
 sallyCloudAIEnabled:()=>true,
 sallyCloudQuestionIsPrivate:()=>false,
 sallyCreateStreamingMessage:()=>({node:{remove(){}},bubble:{classList:{remove(){}}},text:''}),
 sallyUpdateStreamingMessage:(target,text)=>{target.text=String(text||'');},
 sallyFinishStreamingMessage:()=>{},
 sallySpeak:()=>{},
 sallySetStatus:value=>statuses.push(value),
 sallyAddMessage:(role,text)=>{messages.push({role,text});return {remove(){}};},
 sallyIsSinhala:()=>false
};
vm.createContext(context);
vm.runInContext(source+'\nglobalThis.testAskCloud=sallyAskCloudAI;globalThis.testErrorCategory=sallyGeminiErrorCategory;globalThis.testRetryable=sallyIsRetryableGeminiError;',context);

(async()=>{
 assert.equal(context.testErrorCategory(Object.assign(new Error('quota'),{code:429})),'rate_limited');
 assert.equal(context.testErrorCategory(new Error('request timeout')),'timeout');
 assert.equal(context.testErrorCategory(new Error('Failed to fetch network request')),'network_error');
 assert.equal(context.testErrorCategory(primaryError),'service_unavailable');
 assert.equal(context.testErrorCategory(Object.assign(new Error('missing model'),{code:404})),'model_or_endpoint_not_found');
 assert.equal(context.testErrorCategory(Object.assign(new Error('permission denied'),{code:403})),'permission_or_app_check');
 assert.equal(context.testRetryable(primaryError),true);
 await context.testAskCloud('Give me a general science fact');

 const primary=events.find(e=>e.event==='sally.cloud.primary.failed');
 const fallback=events.find(e=>e.event==='sally.cloud.fallback.succeeded');
 const success=events.find(e=>e.event==='sally.cloud.request.succeeded');
 assert.ok(primary,'Primary Gemini failure must be recorded locally');
 assert.equal(primary.details.category,'service_unavailable');
 assert.equal(primary.details.errorCode,'503');
 assert.equal(primary.details.willFallback,true);
 assert.equal(primary.details.firstTokenLatencyMs,null);
 assert.ok(Number.isFinite(primary.details.primaryDurationMs));
 assert.ok(fallback,'Flash Lite success must be recorded locally');
 assert.equal(fallback.details.primaryCategory,'service_unavailable');
 assert.equal(success.details.usedFallback,true);
 assert.equal(success.details.model,'gemini-3.5-flash-lite');

 const diagnosticText=JSON.stringify([primary,fallback,success]);
 assert.ok(!diagnosticText.includes('Give me a general science fact'),'Diagnostics must never include the user prompt');
 assert.ok(!diagnosticText.includes('Water expands'),'Diagnostics must never include model response text');
 assert.ok(!JSON.stringify(primary.details).match(/prompt|question|reply|response/i),'Fallback metadata must not contain prompt/response fields');
 assert.ok(statuses.some(s=>s.includes('service unavailable')),'UI status should explain the normalized fallback reason');

 console.log('PASS primary Gemini errors are categorized without storing prompt or response content');
 console.log('PASS retryable primary failure records timing and switches to Flash Lite');
 console.log('PASS successful fallback records selected model and total request path');
})().catch(error=>{console.error(error);process.exitCode=1;});
