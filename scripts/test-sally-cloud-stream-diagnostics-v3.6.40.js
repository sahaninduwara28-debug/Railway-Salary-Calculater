#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');

const html=fs.readFileSync(path.join(__dirname,'..','www','index.html'),'utf8');
assert.match(html,/const SALLY_GEMINI_PRIMARY_TIMEOUT_MS=15000;/,'Primary Gemini must allow up to 15 seconds');
assert.match(html,/const SALLY_GEMINI_FALLBACK_TIMEOUT_MS=8000;/,'Flash Lite fallback must retain its 8-second timeout');
assert.match(html,/window\._sallyGeminiModel=aiMod\.getGenerativeModel\(geminiAI,\{model:SALLY_GEMINI_MODEL,[\s\S]*?\},\{timeout:SALLY_GEMINI_PRIMARY_TIMEOUT_MS\}\)/,'Primary model must receive the 15-second RequestOptions timeout');
assert.match(html,/window\._sallyGeminiFallbackModel=aiMod\.getGenerativeModel\(geminiAI,\{model:SALLY_GEMINI_FALLBACK_MODEL,[\s\S]*?\},\{timeout:SALLY_GEMINI_FALLBACK_TIMEOUT_MS\}\)/,'Fallback model must retain the 8-second RequestOptions timeout');
console.log('PASS Firebase AI RequestOptions use a 15-second primary timeout and 8-second fallback timeout');
const timeoutHelperStart=html.indexOf('async function sallyGenerateStreamingReplyWithTimeout(');
const timeoutHelperEnd=html.indexOf('\nasync function sallyGenerateStreamingReply(',timeoutHelperStart);
const streamStart=html.indexOf('async function sallyGenerateStreamingReply(');
const streamEnd=html.indexOf('\nasync function sallySpeak',streamStart);
const retryStart=html.indexOf('function sallyIsRetryableGeminiError(error){');
const cloudStart=html.indexOf('async function sallyAskCloudAI(question,researchContext=null){',retryStart);
const cloudEnd=html.indexOf('\n// ===== Sally Hybrid ML V1',cloudStart);
assert.ok(timeoutHelperStart>=0&&timeoutHelperEnd>timeoutHelperStart,'Real per-stage streaming timeout wrapper must exist');
assert.ok(streamStart>=0&&streamEnd>streamStart,'Real Firebase AI streaming helper must exist');
assert.ok(retryStart>=0&&cloudStart>retryStart&&cloudEnd>cloudStart,'Retry classification and cloud request code must exist');

const source=[
 html.slice(timeoutHelperStart,timeoutHelperEnd),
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
 AbortController,AbortSignal,Date,Error,String,console,setTimeout,clearTimeout,
 SALLY_GEMINI_MODEL:'gemini-3.8-flash',
 SALLY_GEMINI_FALLBACK_MODEL:'gemini-3.5-flash-lite',
 SALLY_GEMINI_PRIMARY_TIMEOUT_MS:15000,
 SALLY_GEMINI_FALLBACK_TIMEOUT_MS:8000,
 sallyRequestId:7,sallyRequestController:null,sallyRequestDiagnostics:null,user:{uid:'test-user'},fbAppCheckReady:true,fbAppCheckError:'',recordSallyGeminiUsage:async()=>Promise.resolve(),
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
 assert.equal(context.testErrorCategory(Object.assign(new Error('fetch failed'),{code:'fetch-error'})),'network_error','Firebase fetch-error must be classified as a network/transport failure, never rate_limited');
 assert.equal(context.testRetryable(Object.assign(new Error('fetch failed'),{code:'fetch-error'})),true,'A Firebase fetch-error must permit the Flash Lite fallback');
 assert.equal(context.testErrorCategory(new Error('request id 429 but no HTTP status')),'other','A stray 429 in an unrelated message must not be treated as a rate limit');
 assert.equal(context.testErrorCategory(Object.assign(new Error('quota exhausted'),{code:'resource-exhausted'})),'rate_limited','Explicit RESOURCE_EXHAUSTED remains a rate limit');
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
  assert.ok(Number.isFinite(fallback.details.primaryDurationMs),'Fallback event must contain Primary duration');
  assert.ok(Number.isFinite(fallback.details.fallbackDurationMs),'Fallback event must contain its own duration');
  assert.ok(Number.isFinite(fallback.details.totalDurationMs),'Fallback event must contain total duration');
  assert.ok(Number.isFinite(success.details.totalDurationMs),'Request success event must contain total duration');
  assert.ok(Number.isFinite(success.details.primaryDurationMs),'Request success event must contain Primary duration');
  assert.equal(success.details.fallbackDurationMs,fallback.details.fallbackDurationMs);
 assert.equal(success.details.usedFallback,true);
 assert.equal(success.details.model,'gemini-3.5-flash-lite');

 const diagnosticText=JSON.stringify([primary,fallback,success]);
 assert.ok(!diagnosticText.includes('Give me a general science fact'),'Diagnostics must never include the user prompt');
 assert.ok(!diagnosticText.includes('Water expands'),'Diagnostics must never include model response text');
 assert.ok(!JSON.stringify(primary.details).match(/prompt|question|reply|response/i),'Fallback metadata must not contain prompt/response fields');
 assert.ok(statuses.some(s=>s.includes('service unavailable')),'UI status should explain the normalized fallback reason');


 /* SDK timeout AbortError is retryable and switches to Flash Lite while the request itself remains active. */
 const sdkTimeoutError=new Error('Timeout has expired.');
 sdkTimeoutError.name='AbortError';
 context.window._sallyGeminiModel={async generateContentStream(){throw sdkTimeoutError;}};
 context.sallyRequestId++;
 events.length=0;statuses.length=0;messages.length=0;
 await context.testAskCloud('Give me a general science fact');
 const timedOutPrimary=events.find(e=>e.event==='sally.cloud.primary.failed');
 const timeoutFallback=events.find(e=>e.event==='sally.cloud.fallback.succeeded');
 assert.ok(timedOutPrimary,'Primary SDK timeout must create a diagnostic event');
 assert.equal(timedOutPrimary.details.category,'timeout');
 assert.equal(timedOutPrimary.details.errorName,'AbortError');
 assert.equal(timedOutPrimary.details.timeoutMs,15000);
 assert.ok(timeoutFallback,'SDK timeout must continue to the Flash Lite fallback');
 console.log('PASS Primary SDK timeout is classified and falls back after the 15-second limit');

 /* User-initiated Stop aborts the active request and must not start the fallback model. */
 let fallbackCallsAfterStop=0;
 context.window._sallyGeminiModel={
  generateContentStream(prompt,options){
   return new Promise((resolve,reject)=>{
    options.signal.addEventListener('abort',()=>{
     const stopped=new Error('The operation was aborted.');
     stopped.name='AbortError';
     reject(stopped);
    },{once:true});
   });
  }
 };
 context.window._sallyGeminiFallbackModel={
  async generateContentStream(){
   fallbackCallsAfterStop++;
   throw new Error('Fallback must not run after user Stop');
  }
 };
 context.sallyRequestId++;
 events.length=0;statuses.length=0;messages.length=0;
 const stoppedRequest=context.testAskCloud('Give me a general science fact');
 assert.ok(context.sallyRequestController,'A request controller must exist while Primary Gemini is running');
 context.sallyRequestController.abort();
 await stoppedRequest;
 assert.equal(fallbackCallsAfterStop,0,'Flash Lite must not run after the user explicitly presses Stop');
 assert.equal(events.some(e=>e.event==='sally.cloud.fallback.started'),false,'No fallback-start event may be recorded after user Stop');
 console.log('PASS User Stop cancels Primary Gemini without invoking Flash Lite');


 /* Direct Primary success must record first-token latency without using fallback. */
 context.window._sallyGeminiModel={async generateContentStream(){return {stream:(async function*(){yield {text:()=> 'Primary response'};})(),response:Promise.resolve({text:()=> 'Primary response'})};}};
 context.sallyRequestId++;
 events.length=0;statuses.length=0;messages.length=0;
 await context.testAskCloud('Give me a general science fact');
 const primarySuccess=events.find(e=>e.event==='sally.cloud.primary.succeeded');
 const primaryRequestSuccess=events.find(e=>e.event==='sally.cloud.request.succeeded');
 assert.ok(primarySuccess,'Primary success event must be recorded');
 assert.ok(Number.isFinite(primarySuccess.details.firstTokenLatencyMs),'Primary first-token latency must be recorded');
 assert.equal(primarySuccess.details.firstTokenLatencyMs,primarySuccess.details.primaryFirstTokenLatencyMs);
 assert.equal(primaryRequestSuccess.details.usedFallback,false);
 assert.equal(primaryRequestSuccess.details.fallbackDurationMs,0);
 assert.ok(Number.isFinite(primaryRequestSuccess.details.totalDurationMs));
 console.log('PASS direct Primary success records first-token and end-to-end timing without fallback');

 console.log('PASS primary Gemini errors are categorized without storing prompt or response content');
 console.log('PASS retryable primary failure records timing and switches to Flash Lite');
 console.log('PASS successful fallback records selected model and total request path');
})().catch(error=>{console.error(error);process.exitCode=1;});
