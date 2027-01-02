/* Salary Pro Performance Baseline · Phase 1
 * Privacy-safe, in-memory instrumentation. No user data, network calls or persistence.
 */
(function installSalaryProPerformance(root){
 'use strict';
 if(root.SalaryProPerformance?.version==='1.0.0')return;
 const MAX_SAMPLES=48, SLOW_OPERATION_MS=150, LONG_TASK_MS=50;
 let enabled=true, layoutShiftScore=0;
 const startedAt=Date.now();
 const metrics=Object.create(null);
 const lifecycle=Object.create(null);
 const observers=[];
 function clock(){
  try{const value=root.performance?.now?.();if(Number.isFinite(value))return value}catch(_){}
  return Date.now();
 }
 function safeName(value){
  const text=String(value||'unknown').replace(/[^a-zA-Z0-9_.:-]/g,'_').slice(0,72);
  return text||'unknown';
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
  if(duration>=SLOW_OPERATION_MS){
   try{root.SalaryProDiagnostics?.record?.('warn','performance.slow_operation',{operation:key,durationMs:Math.round(duration),status:status==='error'?'error':'ok'})}catch(_){}
  }
 }
 function recordValue(name,value){
  if(!enabled)return;
  record(name,Number(value)||0,'observed');
 }
 function instrument(target,names){
  if(!target||!Array.isArray(names))return 0;
  let installed=0;
  for(const rawName of names){
   const name=String(rawName||'');
   const original=target[name];
   if(typeof original!=='function'||original.__salaryProPerformanceWrapped)continue;
   function measuredFunction(...args){
    const started=clock();
    const finish=status=>record('function.'+name,clock()-started,status);
    try{
     const result=original.apply(this,args);
     if(result&&typeof result.then==='function'){
      return result.then(value=>{finish('ok');return value},error=>{finish('error');throw error});
     }
     finish('ok');
     return result;
    }catch(error){
     finish('error');
     throw error;
    }
   }
   try{Object.defineProperty(measuredFunction,'name',{value:original.name||name,configurable:true})}catch(_){}
   Object.defineProperty(measuredFunction,'__salaryProPerformanceWrapped',{value:true});
   target[name]=measuredFunction;
   installed++;
  }
  return installed;
 }
 function observe(type,callback,options){
  const Observer=root.PerformanceObserver;
  if(typeof Observer!=='function')return;
  try{
   const observer=new Observer(list=>{
    for(const entry of list.getEntries()){
     try{callback(entry)}catch(_){}
    }
   });
   observer.observe(Object.assign({type,buffered:true},options||{}));
   observers.push(observer);
  }catch(_){}
 }
 function recordNavigation(){
  try{
   const entries=root.performance?.getEntriesByType?.('navigation')||[];
   const nav=entries[0];
   if(!nav)return;
   for(const [key,value] of Object.entries({
    responseStart:nav.responseStart,
    domInteractive:nav.domInteractive,
    domContentLoaded:nav.domContentLoadedEventEnd,
    loadEvent:nav.loadEventEnd,
    total:nav.duration
   })){
    if(Number.isFinite(value)&&value>=0)lifecycle['navigation.'+key+'Ms']=Math.round(value*100)/100;
   }
  }catch(_){}
 }
 function recordLifecycle(name,value){
  if(!enabled||!Number.isFinite(Number(value)))return;
  lifecycle[safeName(name)]=Math.round(Number(value)*100)/100;
 }
 observe('longtask',entry=>{
  if(Number(entry.duration)>=LONG_TASK_MS)record('browser.long_task',entry.duration,'observed');
 });
 observe('event',entry=>{
  const duration=Number(entry.duration)||0;
  if(duration>=LONG_TASK_MS)record('browser.event.'+safeName(entry.name),duration,'observed');
 },{durationThreshold:LONG_TASK_MS});
 observe('layout-shift',entry=>{
  if(!entry.hadRecentInput&&Number.isFinite(Number(entry.value))){
   layoutShiftScore+=Number(entry.value);
   recordLifecycle('layoutShift.cls',layoutShiftScore);
  }
 });
 observe('paint',entry=>{
  if(entry.name==='first-paint'||entry.name==='first-contentful-paint')recordLifecycle('paint.'+entry.name+'Ms',entry.startTime);
 });
 try{
  root.document?.addEventListener?.('DOMContentLoaded',()=>recordLifecycle('lifecycle.domContentLoadedMs',clock()),{once:true});
  root.addEventListener?.('load',()=>{recordNavigation();recordLifecycle('lifecycle.windowLoadMs',clock())},{once:true});
  root.addEventListener?.('salarypro:state-ready',()=>recordLifecycle('lifecycle.stateReadyEventMs',clock()),{once:true});
  root.document?.addEventListener?.('visibilitychange',()=>{
   recordLifecycle(root.document.hidden?'lifecycle.hiddenAtMs':'lifecycle.visibleAtMs',clock());
  });
 }catch(_){}
 function getMemory(){
  try{
   const memory=root.performance?.memory;
   if(!memory)return null;
   const result={};
   for(const key of ['usedJSHeapSize','totalJSHeapSize','jsHeapSizeLimit']){
    const value=Number(memory[key]);
    if(Number.isFinite(value)&&value>=0)result[key+'MB']=Math.round(value/1048576*100)/100;
   }
   return Object.keys(result).length?result:null;
  }catch(_){return null}
 }
 function getReport(){
  const operations=Object.entries(metrics).map(([name,item])=>({
   name,count:item.count,errorCount:item.errorCount,
   averageMs:Math.round(item.totalMs/item.count*100)/100,
   maxMs:Math.round(item.maxMs*100)/100,
   p50Ms:percentile(item.recentMs,.50),
   p95Ms:percentile(item.recentMs,.95),
   recentSampleCount:item.recentMs.length
  })).sort((a,b)=>b.totalMs-a.totalMs);
  return {
   schema:'salary-pro-performance-baseline/v1',
   version:'1.0.0',
   generatedAt:new Date().toISOString(),
   startedAt:new Date(startedAt).toISOString(),
   enabled,
   privacy:{storage:'memory-only',networkRequests:0,userContentCaptured:false,salaryOrAttendanceDataCaptured:false},
   lifecycle:Object.assign({},lifecycle),
   operations,
   layoutShiftScore:Math.round(layoutShiftScore*10000)/10000,
   memory:getMemory()
  };
 }
 function clear(){
  for(const key of Object.keys(metrics))delete metrics[key];
  for(const key of Object.keys(lifecycle))delete lifecycle[key];
  layoutShiftScore=0;
 }
 function setEnabled(value){enabled=value===true;return enabled}
 const api=Object.freeze({
  version:'1.0.0',
  instrument,
  record,
  recordValue,
  recordLifecycle,
  getReport,
  clear,
  setEnabled,
  isEnabled:()=>enabled
 });
 root.SalaryProPerformance=api;
})(globalThis);
