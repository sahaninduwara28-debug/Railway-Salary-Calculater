#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');

const html=fs.readFileSync(path.join(__dirname,'..','www','index.html'),'utf8');
const start=html.indexOf('function sallyStopCloudAI(){');
const end=html.indexOf('\nfunction sallyClearConversation',start);
assert.ok(start>=0&&end>start,'Sally Stop handler must exist');
const source=html.slice(start,end);
assert.ok(html.includes('sallyActiveStreamTarget=streamTarget'),'Cloud requests must register their active streaming message');
assert.ok(html.includes('if(sallyActiveStreamTarget===streamTarget)sallyActiveStreamTarget=null'),'Cloud requests must clear the active stream reference on completion');

function runStopCase(partialText){
 let aborted=false,removed=false,finished=false;
 const diagnosticEvents=[];
 const statuses=[];
 const classes=[];
 const stopButton={classList:{add:value=>classes.push(value)}};
 const controller={abort(){aborted=true;}};
 const target={
  text:partialText,
  node:{remove(){removed=true;}},
  bubble:{classList:{remove(){finished=true;}}}
 };
 const context={
  SALLY_GEMINI_MODEL:'gemini-3.8-flash',SALLY_GEMINI_FALLBACK_MODEL:'gemini-3.5-flash-lite',
  sallyRailwayResearchController:null,
  sallyRequestController:controller,
  sallyRequestDiagnostics:{startedAt:Date.now()-120,phase:'primary',primaryStartedAt:Date.now()-80,primaryDurationMs:0,fallbackStartedAt:0,fallbackDurationMs:0,appCheckDurationMs:12},
  sallyActiveStreamTarget:target,
  sallyRequestId:41,
  sallyIsSinhala:()=>false,
  window:{SalaryProDiagnostics:{record:(level,event,details)=>diagnosticEvents.push({level,event,details})}},
  sallySetStatus:value=>statuses.push(value),
  sallyFinishStreamingMessage:()=>{finished=true;},
  document:{getElementById:id=>id==='sallyInput'?{value:''}:id==='sallyStopBtn'?stopButton:null}
 };
 vm.createContext(context);
 vm.runInContext(source+'\nglobalThis.testStop=sallyStopCloudAI;',context);
 context.testStop();
 return {context,aborted,removed,finished,statuses,classes,diagnosticEvents};
}

const empty=runStopCase('');
assert.equal(empty.aborted,true,'Stop must abort the active Gemini request');
assert.equal(empty.context.sallyRequestId,42,'Stop must invalidate the stopped request immediately');
assert.equal(empty.context.sallyRequestController,null,'Stop must release the request controller immediately');
assert.equal(empty.context.sallyActiveStreamTarget,null,'Stop must clear the active streaming reference');
assert.equal(empty.context.sallyRequestDiagnostics,null,'Stop must release request timing state immediately');
assert.equal(empty.removed,true,'An empty thinking placeholder must be removed immediately');
assert.deepEqual(empty.statuses,['Sally response stopped.'],'Stop must show a clear stopped status');
assert.deepEqual(empty.classes,['hidden'],'Stop button must hide immediately');
const emptyCancelled=empty.diagnosticEvents.find(e=>e.event==='sally.cloud.request.cancelled');
assert.ok(emptyCancelled,'Stop must write a local cancellation diagnostic');
assert.equal(emptyCancelled.details.operation,'stop_button');
assert.equal(emptyCancelled.details.phase,'primary');
assert.equal(emptyCancelled.details.model,'gemini-3.8-flash');
assert.equal(emptyCancelled.details.partialResponse,false);
assert.ok(emptyCancelled.details.elapsedMs>=0);
assert.ok(emptyCancelled.details.primaryDurationMs>=0);
assert.equal(emptyCancelled.details.appCheckDurationMs,12);
console.log('PASS Stop immediately removes the empty Sally is thinking placeholder');

const partial=runStopCase('A partial answer');
assert.equal(partial.aborted,true);
assert.equal(partial.removed,false,'A partial answer should be kept rather than deleted');
assert.equal(partial.finished,true,'A partial answer must lose its streaming/thinking animation');
assert.equal(partial.context.sallyActiveStreamTarget,null);
const partialCancelled=partial.diagnosticEvents.find(e=>e.event==='sally.cloud.request.cancelled');
assert.equal(partialCancelled.details.partialResponse,true,'Stop diagnostics must record whether partial text existed');
console.log('PASS Stop preserves already received partial text and ends its thinking animation');
