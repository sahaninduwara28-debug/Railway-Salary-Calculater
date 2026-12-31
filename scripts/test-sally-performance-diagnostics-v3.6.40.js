#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');

const html=fs.readFileSync(path.join(__dirname,'..','www','index.html'),'utf8');
const start=html.indexOf('/* ===== Developer diagnostics: local-only');
const end=html.indexOf('const SALLY_GEMINI_MODEL',start);
assert.ok(start>=0&&end>start,'Local diagnostics module must exist');
const source=html.slice(start,end);
const storage=new Map();const listeners={};
const localStorage={getItem:key=>storage.has(key)?storage.get(key):null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)};
const window={localStorage,crypto:{randomUUID:()=> 'sally-performance-test-session'},Capacitor:{getPlatform:()=> 'android'},addEventListener:(name,callback)=>{(listeners[name] ||= []).push(callback);}};
const document={documentElement:{lang:'en'},visibilityState:'visible',addEventListener:()=>{},querySelector:()=>({content:'3.6.40'})};
const navigator={onLine:true,userAgent:'SalaryPro-Performance-Test/1.0'};
vm.runInNewContext(source,{window,localStorage,document,navigator,Date,Math,JSON,String,Number,Array,Object,Error,Uint8Array,console});
const api=window.SalaryProDiagnostics;assert.ok(api,'Diagnostics API must be installed');

const safeMetrics={operation:'generate',phase:'primary_failed',model:'gemini-3.8-flash',primaryModel:'gemini-3.8-flash',fallbackModel:'gemini-3.5-flash-lite',category:'timeout',primaryCategory:'timeout',fallbackCategory:'network_error',errorCode:'503',retryable:true,fallbackAvailable:true,willFallback:true,timeoutMs:15000,online:true,ready:true,firstTokenLatencyMs:2300,primaryFirstTokenLatencyMs:2300,fallbackFirstTokenLatencyMs:340,primaryDurationMs:15000,fallbackDurationMs:1200,totalDurationMs:16200,elapsedMs:16200,appCheckDurationMs:25,usedFallback:true,partialResponse:false,privateQuestion:'please do not store this question',replyText:'please do not store this reply'};
api.record('warn','sally.cloud.primary.failed',safeMetrics);
const event=api.getEvents().find(item=>item.event==='sally.cloud.primary.failed');assert.ok(event,'Primary failure diagnostic must be persisted');
for(const key of Object.keys(safeMetrics)){if(['privateQuestion','replyText'].includes(key))continue;assert.equal(event.details[key],safeMetrics[key],'Safe diagnostic field '+key+' must survive local privacy filtering');}
assert.equal(event.details.privateQuestion,undefined,'User prompt content must never be recorded');assert.equal(event.details.replyText,undefined,'Model reply content must never be recorded');

api.record('info','sally.cloud.fallback.succeeded',{model:'gemini-3.5-flash-lite',primaryCategory:'timeout',primaryDurationMs:15000,fallbackDurationMs:1200,firstTokenLatencyMs:340,fallbackFirstTokenLatencyMs:340,totalDurationMs:16200});
const fallback=api.getEvents().find(item=>item.event==='sally.cloud.fallback.succeeded');
assert.equal(fallback.details.primaryDurationMs,15000);assert.equal(fallback.details.fallbackDurationMs,1200);assert.equal(fallback.details.totalDurationMs,16200);

api.record('warn','sally.cloud.request.cancelled',{operation:'stop_button',phase:'fallback',model:'gemini-3.5-flash-lite',elapsedMs:9000,primaryDurationMs:8000,fallbackDurationMs:1000,appCheckDurationMs:0,partialResponse:true});
const cancelled=api.getEvents().find(item=>item.event==='sally.cloud.request.cancelled');
assert.equal(cancelled.details.phase,'fallback');assert.equal(cancelled.details.model,'gemini-3.5-flash-lite');assert.equal(cancelled.details.partialResponse,true);assert.equal(cancelled.details.fallbackDurationMs,1000);

const report=api.getReport();assert.equal(report.app.version,'3.6.40');
const reportText=JSON.stringify(report);assert.ok(!reportText.includes('please do not store this question'));assert.ok(!reportText.includes('please do not store this reply'));
console.log('PASS diagnostics privacy allowlist preserves model, phase, categorized errors and latency metrics');
console.log('PASS prompt and reply content remain excluded from all Sally performance events');
console.log('PASS fallback and Stop/cancel events retain their timing and execution phase');
