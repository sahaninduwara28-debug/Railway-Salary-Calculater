(function(global){
 'use strict';
 const scripts=new Map();
 const modules=new Map();
 const SRC={
  profileSalaryReference:'./railway-salary-reference.js',
  profileIntegration:'./railway-profile-integration.js',
  railwaySalaryReference:'./railway-salary-reference.js',
  railwayResearchLoader:'./railway-research-reference.js',
  railwayResearchBridge:'./railway-research-reference-bridge.js',
  roadmapPages:'./railway-roadmap-pages.js',
  holidayCalendar:'./railway-holiday-calendar.js',
  sallyAutoLearning:'./sally-auto-learning.js',
  dutyRosterEngine:'./lab01-duty-roster-engine.js',
  dutyRosterApp:'./lab01-duty-roster-app.js',
  salaryLiveTracker:'./salary-live-tracker.js',
  railwayOTEngine:'./railway-ot-holiday-engine.js',
  railwayOTAdvisor:'./railway-ot-holiday-advisor.js'
 };
 const VIEW_MODULES={
  profile:['profile'],
  railwaySalaryTools:['railwaySalaryReference'],
  publicHolidayCalendar:['holidayCalendar'],
  more:['roadmapPages'],
  sally:['sally'],
  dutyRoster:['dutyRoster'],
  salaryLive:['salaryLive'],
  railwayOTAdvisor:['railwayOTAdvisor']
 };
 function now(){return global.performance?.now?.()??Date.now()}
 function record(name,duration,source='observed'){
  global.SalaryProPerformance?.record?.('lazy.module.'+name,duration,source);
 }
 function scriptId(key){return 'salaryProLazy_'+key.replace(/[^a-z0-9]+/gi,'_')}
 function loadScript(key){
  if(scripts.has(key))return scripts.get(key);
  const src=SRC[key];
  if(!src)return Promise.reject(new Error('Unknown optional Salary Pro module: '+key));
  const scriptKey=src;
  if(scripts.has(scriptKey))return scripts.get(scriptKey);
  const existing=document.getElementById(scriptId(key));
  if(existing&&existing.dataset.loaded==='1')return Promise.resolve(true);
  const started=now();
  const promise=new Promise((resolve,reject)=>{
   const script=existing||document.createElement('script');
   script.id=scriptId(key);
   script.async=true;
   script.src=src;
   script.onload=()=>{
    script.dataset.loaded='1';
    record(key,now()-started);
    resolve(true);
   };
   script.onerror=()=>{
    scripts.delete(scriptKey);
    script.remove();
    reject(new Error('Optional Salary Pro module could not be loaded: '+key));
   };
   if(!existing)(document.body||document.head||document.documentElement).appendChild(script);
  });
  scripts.set(scriptKey,promise);
  return promise;
 }
 function load(name){
  if(modules.has(name))return modules.get(name);
  let steps;
  if(name==='profile')steps=['profileSalaryReference','profileIntegration'];
  else if(name==='railwaySalaryReference')steps=['railwaySalaryReference'];
  else if(name==='railwayResearchBridge')steps=['railwayResearchLoader','railwayResearchBridge'];
  else if(name==='roadmapPages')steps=['roadmapPages'];
  else if(name==='holidayCalendar')steps=['holidayCalendar'];
  else if(name==='sally')steps=['railwayResearchBridge','sallyAutoLearning'];
  else if(name==='dutyRoster')steps=['dutyRosterEngine','dutyRosterApp'];
  else if(name==='salaryLive')steps=['salaryLiveTracker'];
  else if(name==='railwayOTAdvisor')steps=['railwayOTEngine','railwayOTAdvisor'];
  else return Promise.reject(new Error('Unknown optional Salary Pro feature: '+name));
  const started=now();
  const promise=steps.reduce((chain,key)=>chain.then(()=>loadScript(key)),Promise.resolve())
   .then(()=>{record('feature_'+name,now()-started);return true;})
   .catch(error=>{modules.delete(name);throw error;});
  modules.set(name,promise);
  return promise;
 }
 function schedule(name,delayMs=0){
  return new Promise((resolve,reject)=>{
   global.setTimeout(()=>{
    const run=()=>load(name).then(resolve,reject);
    if(typeof global.requestIdleCallback==='function'){
     global.requestIdleCallback(run,{timeout:1400});
    }else global.setTimeout(run,0);
   },Math.max(0,Number(delayMs)||0));
  });
 }
 function onView(id){
  const name=VIEW_MODULES[id];
  if(!name)return Promise.resolve(false);
  if(id==='more')return schedule('roadmapPages',250);
  if(id==='publicHolidayCalendar')return schedule('holidayCalendar',0);
  if(id==='sally')return load('sally');
  if(id==='dutyRoster')return load('dutyRoster');
  if(id==='salaryLive')return load('salaryLive');
  if(id==='railwayOTAdvisor')return load('railwayOTAdvisor');
  return load(name[0]);
 }
 function open(name,callback){
  return load(name).then(()=>typeof callback==='function'?callback():true);
 }
 global.SalaryProLazyModules=Object.freeze({
  load,loadScript,schedule,onView,open,
  isLoaded:name=>modules.has(name),
  loadedScripts:()=>Array.from(scripts.entries()).filter(([,promise])=>promise).map(([key])=>key)
 });
})(window);
