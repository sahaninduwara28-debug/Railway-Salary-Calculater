/* Salary Pro universal secondary-page Back navigation. */
(function (global) {
 'use strict';
 const ROOT=new Set(['dashboard','entries','history','sally','more']);
 const $=id=>document.getElementById(id);
 const originalTab=global.tab;
 if(typeof originalTab!=='function'||originalTab.__salaryProWrapped)return;
 let current=document.querySelector('.tabview:not(.hidden)')?.id||'dashboard';
 const stack=[];
 function title(section){
  const h=section?.querySelector('h1,h2');return (h?.textContent||section?.id||'Salary Pro').trim().replace(/\s+/g,' ');
 }
 function installStyles(){
  if($('salaryProNavigationStyles'))return;
  const style=document.createElement('style');style.id='salaryProNavigationStyles';
  style.textContent=[
   '.app-page-backbar{position:sticky;top:0;z-index:35;display:flex;align-items:center;gap:12px;padding:8px 0 12px;margin:0 0 4px;background:linear-gradient(180deg,var(--bg) 82%,transparent)}',
   '.app-page-backbar button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;min-width:100px;padding:9px 15px;border:1px solid var(--line);border-radius:14px;background:var(--panel2);color:var(--txt);font:inherit;font-size:13px;font-weight:800;box-shadow:0 5px 16px rgba(0,0,0,.08)}',
   '.app-page-backbar button:active{transform:scale(.98)}',
   '.app-page-backbar .app-page-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted);font-size:12px;font-weight:700}',
   '@media(prefers-reduced-motion:no-preference){.app-page-backbar button{transition:transform .12s ease,background .12s ease}}'
  ].join('');
  document.head.appendChild(style);
 }
 function backLabel(){const target=stack.length?stack[stack.length-1]:'more';return title($(target));}
 function ensureToolbar(section){
  if(!section||ROOT.has(section.id)||section.querySelector(':scope > .app-page-backbar'))return;
  const bar=document.createElement('div');bar.className='app-page-backbar';
  const button=document.createElement('button');button.type='button';button.setAttribute('aria-label','Go back to the previous Salary Pro page');
  button.innerHTML='<span aria-hidden="true">←</span><span>Back</span>';
  button.addEventListener('click',()=>global.appNavigateBack());
  const label=document.createElement('span');label.className='app-page-title';label.textContent='Back to '+backLabel();
  bar.append(button,label);section.insertBefore(bar,section.firstChild);
 }
 function refresh(){
  document.querySelectorAll('.tabview[id]').forEach(ensureToolbar);
  const label=$(current)?.querySelector(':scope > .app-page-backbar .app-page-title');
  if(label)label.textContent='Back to '+backLabel();
 }
 function sallyCanAutoStart(){
  if(current!=='sally'||document.hidden)return false;
  const shell=$('appShell'),lock=$('lockOverlay');
  if(shell&&shell.style.visibility==='hidden')return false;
  if(lock&&!lock.classList.contains('hidden'))return false;
  return true;
 }
 let sallyStartTimer=null;
 function scheduleSallyAutoStart(){
  if(sallyStartTimer!==null)clearTimeout(sallyStartTimer);
  sallyStartTimer=setTimeout(()=>{
   sallyStartTimer=null;
   if(sallyCanAutoStart()&&typeof global.sallyOnPageActivated==='function')global.sallyOnPageActivated();
  },350);
 }
 function runLifecycle(id){
  if(id==='sally')scheduleSallyAutoStart();
  if(id==='publicHolidayCalendar')global.SalaryProHolidayCalendar?.init?.();
  if(id==='leavePlanner')global.SalaryProRoadmapApp?.renderLeavePlans?.();
  if(id==='salaryArrears')global.SalaryProRoadmapApp?.renderArrearsScenarios?.();
  if(id==='careerHub')global.SalaryProRoadmapApp?.initCareerReference?.();
  if(id==='careerHub')global.SalaryProRoadmapApp?.renderCareerEvents?.();
 }
 function navigate(id,btn){
  if(!id||typeof originalTab!=='function')return;
  if(id!==current){
   if(ROOT.has(id))stack.length=0;
   else if(current)stack.push(current);
   else stack.push('more');
   current=id;
  }
  const result=originalTab.call(global,id,btn);
  refresh();runLifecycle(id);return result;
 }
 navigate.__salaryProWrapped=true;global.tab=navigate;
 global.appNavigateBack=function(){
  if(current==='settings'&&$('settingsHome')?.classList.contains('hidden')&&typeof global.closeSettingsPage==='function'){
   global.closeSettingsPage();refresh();return;
  }
  let target=stack.pop();
  while(target===current&&stack.length)target=stack.pop();
  if(!target||!$(target))target='more';
  if(!$(target))target='dashboard';
  current=target;originalTab.call(global,target);refresh();runLifecycle(target);
 };
 global.SalaryProNavigation=Object.freeze({getCurrentPage:()=>current,getHistory:()=>stack.slice(),back:()=>global.appNavigateBack(),refresh});
 installStyles();refresh();
 global.addEventListener('salarypro:roadmap-pages-ready',refresh);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)scheduleSallyAutoStart();});
 const lockOverlay=$('lockOverlay');
 if(lockOverlay&&typeof MutationObserver==='function'){
  new MutationObserver(()=>scheduleSallyAutoStart()).observe(lockOverlay,{attributes:true,attributeFilter:['class']});
 }
 if(current==='sally')scheduleSallyAutoStart();
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',refresh,{once:true});
 const appPlugin=global.Capacitor?.Plugins?.App;
 if(appPlugin&&typeof appPlugin.addListener==='function'){
  Promise.resolve(appPlugin.addListener('backButton',()=>{if(stack.length||!ROOT.has(current))global.appNavigateBack();}))
   .catch(error=>console.warn('Native back-button bridge unavailable:',error));
 }
})(window);
