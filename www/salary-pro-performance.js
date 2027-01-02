/* Salary Pro Performance Baseline · Phase 1/2
 * Privacy-safe, in-memory instrumentation. No user data, network calls or persistence.
 */
(function installSalaryProPerformance(root){
 'use strict';
 if(root.SalaryProPerformance?.version==='1.3.0')return;
 const MAX_SAMPLES=48, MAX_INTERACTIONS=48, MAX_LONG_FRAMES=48, MAX_LONG_TASKS=32, SLOW_OPERATION_MS=150, LONG_TASK_MS=50, INTERACTION_SETTLE_MS=180;
 let enabled=true, layoutShiftScore=0;
 const startedAt=Date.now();
 const metrics=Object.create(null);
 const lifecycle=Object.create(null);
 const observers=[];
 const capabilities={longTasks:false,eventTiming:false,longAnimationFrames:false,layoutShift:false,paint:false,memory:false};
 const pendingInteractions=new Map();
 const recentInteractions=[];
 const recentLongTasks=[];
 const longAnimationFrames=[];
 const performanceNow=()=>{try{const n=root.performance?.now?.();if(Number.isFinite(n))return n}catch(_){}return Date.now()};
 function safeName(value){
  const text=String(value||'unknown').replace(/[^a-zA-Z0-9_.:-]/g,'_').slice(0,72);
  return text||'unknown';
 }
 function safeUiIdentifier(value){
  const text=String(value||'').trim();
  if(!text||text.length>64||/[0-9@]/.test(text)||!/^[a-zA-Z][a-zA-Z_:-]*$/.test(text))return '';
  return text;
 }
 function describeInteractionTarget(target){
  if(!target||typeof target!=='object')return {};
  let node=target;
  try{if(typeof node.closest==='function')node=node.closest('button,[role="button"],a,input,select,textarea,[onclick],[data-action]')||node}catch(_){}
  const info={};
  const tag=String(node?.tagName||'').toUpperCase();
  if(/^[A-Z][A-Z0-9-]{0,20}$/.test(tag))info.targetTag=tag;
  const id=safeUiIdentifier(node?.id);
  if(id)info.targetId=id;
  let role='',action='',handler='';
  try{role=safeUiIdentifier(node?.getAttribute?.('role'));action=safeUiIdentifier(node?.getAttribute?.('data-action')||node?.dataset?.action);const inline=String(node?.getAttribute?.('onclick')||'');const match=inline.match(/^\s*([A-Za-z_$][\w$]*)\s*\(/);handler=match?safeUiIdentifier(match[1]):''}catch(_){}
  if(role)info.targetRole=role;
  if(action)info.targetAction=action;
  if(handler)info.targetHandler=handler;
  return info;
 }
 function safeSource(value){
  const raw=String(value||'').split(/[?#]/,1)[0];
  if(!raw)return '';
  try{
   const parsed=new URL(raw,root.location?.href||'https://local.invalid/');
   return (parsed.host?parsed.host+'/':'')+parsed.pathname.split('/').filter(Boolean).slice(-3).join('/').slice(0,160);
  }catch(_){return raw.slice(-160)}
 }
 function percentile(values,ratio){
  if(!values.length)return 0;
  const sorted=values.slice().sort((a,b)=>a-b);
  return Math.round(sorted[Math.min(sorted.length-1,Math.max(0,Math.ceil(ratio*sorted.length)-1))]*100)/100;
 }
 function record(name,durationMs,status='ok'){
  if(!enabled)return;
  const key=safeName(name),duration=Math.max(0,Number(durationMs)||0);
  const item=metrics[key]||(metrics[key]={count:0,errorCount:0,totalMs:0,maxMs:0,recentMs:[]});
  item.count++;
  if(status==='error')item.errorCount++;
  item.totalMs+=duration;
  item.maxMs=Math.max(item.maxMs,duration);
  item.recentMs.push(Math.round(duration*100)/100);
  if(item.recentMs.length>MAX_SAMPLES)item.recentMs.shift();
  // Raw browser-observed events are aggregated, never emitted as hundreds of warnings.
  if(duration>=SLOW_OPERATION_MS&&status!=='observed'){
   try{root.SalaryProDiagnostics?.record?.(status==='error'?'error':'warn','performance.slow_operation',{operation:key,durationMs:Math.round(duration),status})}catch(_){}
  }
 }
 function recordValue(name,value){if(enabled)record(name,Number(value)||0,'observed')}
 async function measureAsync(name,operation){
  const start=performanceNow();
  try{
   const result=await operation();
   record('stage.'+safeName(name),performanceNow()-start,'observed');
   return result;
  }catch(error){
   record('stage.'+safeName(name),performanceNow()-start,'error');
   throw error;
  }
 }
 function measureSync(name,operation){
  const start=performanceNow();
  try{
   const result=operation();
   record('stage.'+safeName(name),performanceNow()-start,'observed');
   return result;
  }catch(error){
   record('stage.'+safeName(name),performanceNow()-start,'error');
   throw error;
  }
 }
 function instrument(target,names){
  if(!target||!Array.isArray(names))return 0;
  let installed=0;
  for(const rawName of names){
   const name=String(rawName||'');
   const original=target[name];
   if(typeof original!=='function'||original.__salaryProPerformanceWrapped)continue;
   function measuredFunction(...args){
    const started=performanceNow();
    const finish=status=>record('function.'+name,performanceNow()-started,status);
    try{
     const result=original.apply(this,args);
     if(result&&typeof result.then==='function'){
      return result.then(value=>{finish('ok');return value},error=>{finish('error');throw error});
     }
     finish('ok');return result;
    }catch(error){finish('error');throw error}
   }
   try{Object.defineProperty(measuredFunction,'name',{value:original.name||name,configurable:true})}catch(_){}
   Object.defineProperty(measuredFunction,'__salaryProPerformanceWrapped',{value:true});
   target[name]=measuredFunction;installed++;
  }
  return installed;
 }
 function observe(type,callback,options){
  const Observer=root.PerformanceObserver;
  if(typeof Observer!=='function')return false;
  try{
   const observer=new Observer(list=>{
    for(const entry of list.getEntries()){try{callback(entry)}catch(_){}}
   });
   observer.observe(Object.assign({type,buffered:true},options||{}));
   observers.push(observer);capabilities[type==='longtask'?'longTasks':type==='event'?'eventTiming':type==='long-animation-frame'?'longAnimationFrames':type==='layout-shift'?'layoutShift':type==='paint'?'paint':type]=true;
   return true;
  }catch(_){return false}
 }
 function overlappingLongTasks(start,end){
  const from=Number(start)||0,to=Number(end)||0;
  if(to<=from)return [];
  return recentLongTasks.map(task=>{
   const overlap=Math.max(0,Math.min(to,task.startTimeMs+task.durationMs)-Math.max(from,task.startTimeMs));
   return overlap>0?{startTimeMs:task.startTimeMs,durationMs:task.durationMs,overlapMs:round(overlap),attribution:task.attribution}:null;
  }).filter(Boolean).sort((a,b)=>b.overlapMs-a.overlapMs).slice(0,3);
 }
 function flushInteraction(id){
  const item=pendingInteractions.get(id);
  if(!item)return;
  pendingInteractions.delete(id);
  const value=item.best;
  if(!value)return;
  const processingStart=value.startTimeMs+value.inputDelayMs;
  const processingEnd=processingStart+value.processingMs;
  const inputBlockingTasks=overlappingLongTasks(value.startTimeMs,processingStart);
  const processingBlockingTasks=overlappingLongTasks(processingStart,processingEnd);
  record('browser.interaction.duration',value.durationMs,'observed');
  record('browser.interaction.input_delay',value.inputDelayMs,'observed');
  record('browser.interaction.processing',value.processingMs,'observed');
  record('browser.interaction.presentation_delay',value.presentationDelayMs,'observed');
  recentInteractions.push({
   interactionId:id,
   name:value.name,
   startTimeMs:round(value.startTimeMs),
   durationMs:round(value.durationMs),
   inputDelayMs:round(value.inputDelayMs),
   processingMs:round(value.processingMs),
   presentationDelayMs:round(value.presentationDelayMs),
   targetTag:value.targetTag||'',
   targetId:value.targetId||'',
   targetRole:value.targetRole||'',
   targetAction:value.targetAction||'',
   targetHandler:value.targetHandler||'',
   inputBlockingTasks,
   processingBlockingTasks
  });
  if(recentInteractions.length>MAX_INTERACTIONS)recentInteractions.shift();
 }
 function round(value){return Math.round((Number(value)||0)*100)/100}
 observe('longtask',entry=>{
  const duration=Number(entry.duration)||0;
  if(duration<LONG_TASK_MS)return;
  record('browser.long_task',duration,'observed');
  const attribution=Array.isArray(entry.attribution)?entry.attribution.slice(0,3).map(item=>({
   name:safeName(item.name||'unknown'),
   containerType:safeName(item.containerType||'unknown'),
   containerName:safeUiIdentifier(item.containerName),
   containerId:safeUiIdentifier(item.containerId)
  })): [];
  recentLongTasks.push({
   startTimeMs:round(Number(entry.startTime)||performanceNow()),
   durationMs:round(duration),
   attribution
  });
  if(recentLongTasks.length>MAX_LONG_TASKS)recentLongTasks.shift();
 });
 // Event Timing entries belonging to one touch/click/key action are grouped by interactionId.
 // The longest event in an interaction is used once, avoiding pointer/touch/mouse duplicate counts.
 observe('event',entry=>{
  const id=Number(entry.interactionId)||0;
  if(id<=0)return;
  const duration=Math.max(0,Number(entry.duration)||0);
  const start=Number(entry.startTime)||0,processingStart=Number(entry.processingStart)||start,processingEnd=Number(entry.processingEnd)||processingStart;
  const candidate=Object.assign({
   name:safeName(entry.name),
   startTimeMs:start,
   durationMs:duration,
   inputDelayMs:Math.max(0,processingStart-start),
   processingMs:Math.max(0,processingEnd-processingStart),
   presentationDelayMs:Math.max(0,duration-(processingEnd-start))
  },describeInteractionTarget(entry.target));
  let pending=pendingInteractions.get(id);
  if(!pending){pending={best:candidate,timer:null};pendingInteractions.set(id,pending)}
  else if(candidate.durationMs>pending.best.durationMs)pending.best=candidate;
  if(pending.timer!==null){try{root.clearTimeout?.(pending.timer)}catch(_){}}
  pending.timer=root.setTimeout(()=>flushInteraction(id),INTERACTION_SETTLE_MS);
 },{durationThreshold:16});
 observe('long-animation-frame',entry=>{
  const duration=Number(entry.duration)||0;
  if(duration<LONG_TASK_MS)return;
  record('browser.long_animation_frame',duration,'observed');
  const scripts=Array.isArray(entry.scripts)?entry.scripts.slice().sort((a,b)=>(Number(b.duration)||0)-(Number(a.duration)||0)).slice(0,5).map(script=>({
   durationMs:round(script.duration),
   invokerType:safeName(script.invokerType||'unknown'),
   invoker:safeName(script.invoker||'unknown'),
   source:safeSource(script.sourceURL),
   functionName:safeName(script.sourceFunctionName||'unknown'),
   sourcePosition:Number.isFinite(Number(script.sourceCharPosition))?Number(script.sourceCharPosition):null
  })):[];
  longAnimationFrames.push({
   durationMs:round(duration),
   blockingDurationMs:round(entry.blockingDuration),
   renderStartMs:round(entry.renderStart),
   styleAndLayoutStartMs:round(entry.styleAndLayoutStart),
   scripts
  });
  if(longAnimationFrames.length>MAX_LONG_FRAMES)longAnimationFrames.shift();
 });
 observe('layout-shift',entry=>{
  if(!entry.hadRecentInput&&Number.isFinite(Number(entry.value))){
   layoutShiftScore+=Number(entry.value);recordLifecycle('layoutShift.cls',layoutShiftScore);
  }
 });
 observe('paint',entry=>{
  if(entry.name==='first-paint'||entry.name==='first-contentful-paint')recordLifecycle('paint.'+entry.name+'Ms',entry.startTime);
 });
 function recordNavigation(){
  try{
   const nav=(root.performance?.getEntriesByType?.('navigation')||[])[0];
   if(!nav)return;
   for(const [key,value] of Object.entries({
    responseStart:nav.responseStart,domInteractive:nav.domInteractive,
    domContentLoaded:nav.domContentLoadedEventEnd,loadEvent:nav.loadEventEnd,total:nav.duration
   }))if(Number.isFinite(value)&&value>=0)lifecycle['navigation.'+key+'Ms']=round(value);
  }catch(_){}
 }
 function recordLifecycle(name,value){
  if(!enabled||!Number.isFinite(Number(value)))return;
  lifecycle[safeName(name)]=round(value);
 }
 try{
  root.document?.addEventListener?.('DOMContentLoaded',()=>recordLifecycle('lifecycle.domContentLoadedMs',performanceNow()),{once:true});
  root.addEventListener?.('load',()=>{recordNavigation();recordLifecycle('lifecycle.windowLoadMs',performanceNow())},{once:true});
  root.addEventListener?.('salarypro:state-ready',()=>recordLifecycle('lifecycle.stateReadyEventMs',performanceNow()),{once:true});
  root.document?.addEventListener?.('visibilitychange',()=>recordLifecycle(root.document.hidden?'lifecycle.hiddenAtMs':'lifecycle.visibleAtMs',performanceNow()));
 }catch(_){}
 function getMemory(){
  try{
   const memory=root.performance?.memory;if(!memory)return null;
   capabilities.memory=true;
   const result={};
   for(const key of ['usedJSHeapSize','totalJSHeapSize','jsHeapSizeLimit']){
    const value=Number(memory[key]);if(Number.isFinite(value)&&value>=0)result[key+'MB']=round(value/1048576);
   }
   return Object.keys(result).length?result:null;
  }catch(_){return null}
 }
 function getReport(){
  for(const [id,item] of pendingInteractions)if(item.timer===null)flushInteraction(id);
  const memory=getMemory();
  const operations=Object.entries(metrics).map(([name,item])=>({
   name,count:item.count,errorCount:item.errorCount,
   averageMs:round(item.totalMs/item.count),maxMs:round(item.maxMs),
   p50Ms:percentile(item.recentMs,.50),p95Ms:percentile(item.recentMs,.95),
   recentSampleCount:item.recentMs.length
  })).sort((a,b)=>b.totalMs-a.totalMs);
  return {
   schema:'salary-pro-performance-baseline/v1',version:'1.3.0',
   generatedAt:new Date().toISOString(),startedAt:new Date(startedAt).toISOString(),enabled,
   privacy:{storage:'memory-only',networkRequests:0,userContentCaptured:false,salaryOrAttendanceDataCaptured:false},
   capabilities:Object.assign({},capabilities),
   lifecycle:Object.assign({},lifecycle),operations,
   interactionSamples:recentInteractions.slice(),
   longTaskSamples:recentLongTasks.slice(),
   longAnimationFrames:longAnimationFrames.slice(),
   layoutShiftScore:round(layoutShiftScore),memory
  };
 }
 function clear(){
  for(const key of Object.keys(metrics))delete metrics[key];
  for(const key of Object.keys(lifecycle))delete lifecycle[key];
  pendingInteractions.clear();recentInteractions.length=0;recentLongTasks.length=0;longAnimationFrames.length=0;layoutShiftScore=0;
 }
 function setEnabled(value){enabled=value===true;return enabled}
 const api=Object.freeze({
  version:'1.2.0',instrument,record,recordValue,measureAsync,measureSync,recordLifecycle,
  getReport,clear,setEnabled,isEnabled:()=>enabled
 });
 root.SalaryProPerformance=api;
})(globalThis);
