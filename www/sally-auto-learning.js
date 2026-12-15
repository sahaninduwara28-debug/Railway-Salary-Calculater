/* Sally V3.6.44 — reliable opt-in official-source auto-learning.
 * Runs only while the app page is active or when it is opened/foregrounded.
 * Stores public official extracts locally; never reads or uploads Salary Pro records.
 */
(() => {
 'use strict';
 const AUTO_KEY='salaryProSallyAutoLearningV1';
 const LAST_SUCCESS_KEY='salaryProSallyAutoLearningLastSuccessV1';
 const LAST_ATTEMPT_KEY='salaryProSallyAutoLearningLastAttemptV1';
 const UPDATE_INTERVAL_MS=24*60*60*1000;
 const RETRY_INTERVAL_MS=6*60*60*1000;
 let refreshPromise=null,intervalId=null,installed=false,activeAutoController=null;
 const originalSaveKnowledge=window.sallySaveKnowledge;
 let activeResearchController=null;

 const researchAllowed=()=>typeof sallyResearchEnabled==='function'&&sallyResearchEnabled();
 const autoAllowed=()=>researchAllowed()&&localStorage.getItem(AUTO_KEY)==='1';
 const status=message=>{const el=document.getElementById('sallyKnowledgeStatus');if(el)el.textContent=message};
 const notes=()=>{try{const rows=JSON.parse(localStorage.getItem(SALLY_KNOWLEDGE_KEY)||'[]');return Array.isArray(rows)?rows.filter(x=>x&&x.title&&x.extract&&x.url):[]}catch{return []}};
 const hash=value=>{let h=2166136261;const s=String(value||'');for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return('00000000'+(h>>>0).toString(16)).slice(-8)};
 const timestamp=value=>{const n=Date.parse(value||'');return Number.isFinite(n)?n:0};
 const localDate=value=>value?new Date(value).toLocaleString():'not yet';

 function renderStatus(){
  const all=notes(),official=all.filter(x=>x.sourceType==='railway-official'),last=localStorage.getItem(LAST_SUCCESS_KEY);
  let line=all.length+' saved knowledge note(s) · local device only';
  if(official.length)line+=' · '+official.length+' official source(s)';
  line+=' · last successful update: '+localDate(last);
  if(autoAllowed())line+=' · automatic updates on (~24h)';
  status(line+'.');
  const t=document.getElementById('sallyAutoLearnToggle');
  if(t){t.checked=autoAllowed();t.disabled=!researchAllowed()}
  const researchHint=document.getElementById('sallyResearchConsentHint');
  if(researchHint)researchHint.textContent=researchAllowed()?'Enabled. Sally may fetch approved public sources when you ask or when Automatic Knowledge Updates is enabled. No Salary Pro records are sent.':'Off. Sally will not fetch public sources until you explicitly enable this permission.';
  const autoHint=document.getElementById('sallyAutoLearnHint');
  if(autoHint)autoHint.textContent=autoAllowed()?'Enabled. Sally checks approved public sources after app launch or foreground return and about every 24 hours while the app is active. It does not run while the app is closed.':'Off. Enable this separately to allow periodic official-source checks while the app is active.';
 }

 function saveOfficial(item,host){
  if(item?.sourceType!=='railway-official'&&typeof originalSaveKnowledge==='function')return originalSaveKnowledge(item,host);
  const rows=notes(),key=String(item.sourceId||item.pageid||item.url);
  const previous=rows.find(x=>x.sourceType==='railway-official'&&String(x.sourceId||x.pageid||x.url)===key);
  const currentExtract=String(item.extract||'').slice(0,6200),currentHash=String(item.contentHash||hash(currentExtract));
  const history=Array.isArray(previous?.history)?previous.history.slice():[];
  const now=new Date().toISOString();
  if(previous?.extract&&previous.contentHash&&previous.contentHash!==currentHash){
   history.unshift({extract:previous.extract,contentHash:previous.contentHash,retrievedAt:previous.retrievedAt||previous.savedAt||'',supersededAt:now});
  }
  const record=previous&&previous.contentHash===currentHash
   ?{...previous,lastCheckedAt:item.retrievedAt||now,sourceNote:item.note||previous.sourceNote}
   :{...previous,...item,sourceId:key,pageid:key,extract:currentExtract,contentHash:currentHash,savedAt:previous?.savedAt||now,updatedAt:previous?now:(item.retrievedAt||now),lastCheckedAt:item.retrievedAt||now,history:history.slice(0,5)};
  const next=[record,...rows.filter(x=>!(x.sourceType==='railway-official'&&String(x.sourceId||x.pageid||x.url)===key))].slice(0,100);
  try{localStorage.setItem(SALLY_KNOWLEDGE_KEY,JSON.stringify(next));renderStatus();if(host){host.disabled=true;host.textContent='✓ Saved locally'}return true}
  catch(e){status('Could not save Sally knowledge: local device storage is full.');return false}
 }

 function delay(ms,signal){
  return new Promise((resolve,reject)=>{
   if(signal?.aborted){const e=new Error('Research aborted');e.name='AbortError';reject(e);return}
   const id=setTimeout(()=>{signal?.removeEventListener?.('abort',abort);resolve()},ms);
   const abort=()=>{clearTimeout(id);signal?.removeEventListener?.('abort',abort);const e=new Error('Research aborted');e.name='AbortError';reject(e)};
   signal?.addEventListener?.('abort',abort,{once:true});
  });
 }

 async function fetchOfficial(source,query,signal){
  const endpoint=sallyRailwayReaderUrl(source);let lastError=null;
  for(let attempt=0;attempt<2;attempt++){
   if(signal?.aborted){const e=new Error('Research aborted');e.name='AbortError';throw e}
   try{
    const response=await fetch(endpoint,{method:'GET',headers:{Accept:'text/plain','X-Respond-With':'markdown','X-Cache-Tolerance':'3600','DNT':'1'},signal});
    if(!response.ok){const e=new Error(source.id+' returned HTTP '+response.status);e.status=response.status;e.retryable=[408,425,429,500,502,503,504].includes(response.status);throw e}
    const raw=await response.text(),extract=sallySelectRailwayExcerpt(raw,query,source);
    if(extract.length<120){const e=new Error(source.id+' returned no readable text');e.retryable=true;throw e}
    return {...source,extract,contentHash:hash(extract),retrievedAt:new Date().toISOString(),reader:'Jina Reader'};
   }catch(e){
    if(signal?.aborted||e?.name==='AbortError')throw e;
    lastError=e;if(attempt>=1||e?.retryable===false)throw e;
    await delay(900,signal);
   }
  }
  throw lastError||new Error(source.id+' could not be retrieved');
 }

 async function fetchLimited(sources,query,signal,limit=2){
  const result=new Array(sources.length);let cursor=0;
  const worker=async()=>{while(true){const i=cursor++;if(i>=sources.length)return;try{result[i]={status:'fulfilled',value:await fetchOfficial(sources[i],query,signal)}}catch(reason){result[i]={status:'rejected',reason}}}};
  await Promise.all(Array.from({length:Math.min(limit,sources.length)},worker));
  return result;
 }

 function findSavedForQuestion(query){
  const ids=new Set(sallyRailwaySourcesForQuestion(query).map(x=>x.id));
  return notes().filter(x=>x.sourceType==='railway-official'&&ids.has(String(x.sourceId||x.pageid||''))).sort((a,b)=>timestamp(b.lastCheckedAt||b.retrievedAt||b.savedAt)-timestamp(a.lastCheckedAt||a.retrievedAt||a.savedAt));
 }

 function useSaved(query,items){
  const sources=items.map(x=>({...x,id:x.sourceId||x.pageid,note:x.sourceNote||SALLY_RAILWAY_RULE_SOURCES.find(s=>s.id===(x.sourceId||x.pageid))?.note||'Previously saved official source.',saved:true,retrievedAt:x.lastCheckedAt||x.retrievedAt||x.savedAt||''}));
  const oldest=Math.min(...sources.map(x=>timestamp(x.retrievedAt)||0));
  const stale=!oldest||Date.now()-oldest>UPDATE_INTERVAL_MS;
  const useCloud=researchAllowed()&&sallyCloudAIEnabled()&&!!user&&navigator.onLine!==false;
  if(useCloud){
   sallyAskCloudAI(query,{type:'railway-official-rules',sources});
   sallyRenderRailwayRuleSources(query,sources,false);
  }else{
   sallyReply(query,stale?'Sallyගේ සුරැකි නිල මූලාශ්‍ර භාවිත කළා. මේ සටහන් පැරණි විය හැකියි; අලුත් සංශෝධන තිබේදැයි මුල් නිල සබැඳිවලින් තහවුරු කරන්න.':'Sallyගේ සුරැකි නිල මූලාශ්‍රවලින් අදාළ තොරතුරු සොයාගත්තා. අවශ්‍ය නම් සම්පූර්ණ නිල ලේඛනය විවෘත කර බලන්න.',stale?'Using Sally’s saved official sources. These notes may be out of date; check original links for later amendments.':'Found relevant information in Sally’s saved official sources. Open the original documents for full details.');
   sallyRenderRailwayRuleSources(query,sources,true);
  }
  if(autoAllowed())void refresh({force:false});
 }

 async function refresh(options={}){
  const force=!!options.force;
  if(!researchAllowed()){status('Internet research is off. Enable official-source research first.');return {skipped:'consent'}}
  if(!force&&!autoAllowed())return {skipped:'auto-learning-disabled'};
  if(navigator.onLine===false){status('Offline · saved knowledge remains available.');return {skipped:'offline'}}
  if(refreshPromise)return refreshPromise;
  const now=Date.now(),last=timestamp(localStorage.getItem(LAST_SUCCESS_KEY)),attempt=timestamp(localStorage.getItem(LAST_ATTEMPT_KEY));
  if(!force&&last&&now-last<UPDATE_INTERVAL_MS)return {skipped:'not-due'};
  if(!force&&attempt&&now-attempt<RETRY_INTERVAL_MS)return {skipped:'retry-backoff'};
  refreshPromise=(async()=>{
   const controller=new AbortController();activeAutoController=controller;let timer=null;
   try{
    localStorage.setItem(LAST_ATTEMPT_KEY,new Date().toISOString());
    status('Sally is checking approved official sources and saving new public information…');
    timer=setTimeout(()=>controller.abort(),75000);
    const results=await fetchLimited(SALLY_RAILWAY_RULE_SOURCES,'Sri Lanka Railway salary overtime leave rules',controller.signal,2);
    if(controller.signal.aborted){const e=new Error('Automatic research timed out');e.name='AbortError';throw e}
    const accepted=results.filter(x=>x.status==='fulfilled').map(x=>x.value),failed=results.length-accepted.length;
    if(!accepted.length)throw new Error('No approved official source could be retrieved.');
    let saved=0;
    accepted.forEach(source=>{if(saveOfficial({sourceId:source.id,pageid:source.id,title:source.title,extract:source.extract,url:source.url,language:'official',sourceType:'railway-official',note:source.note,sourceNote:source.note,contentHash:source.contentHash,retrievedAt:source.retrievedAt},null))saved++});
    if(!saved)throw new Error('Official information was retrieved but could not be saved on this device.');
    const done=new Date().toISOString();if(failed===0)localStorage.setItem(LAST_SUCCESS_KEY,done);renderStatus();
    status(failed===0?'Automatic update complete · '+saved+' official source(s) saved · '+new Date(done).toLocaleString()+'.':'Partial automatic update · '+saved+' source(s) saved · '+failed+' unavailable. A retry will be allowed after the backoff period.');
    window.SalaryProDiagnostics?.record('info','sally.railway_rules.auto_learning.completed',{sourcesRetrieved:saved,sourcesUnavailable:failed});
    return {updated:saved,unavailable:failed};
   }catch(e){
    const cancelled=e?.name==='AbortError'&&!autoAllowed();
    const message=cancelled?'Automatic knowledge updates stopped.':(e?.name==='AbortError'?'Automatic research timed out.':'Automatic update unavailable: '+String(e?.message||'Network error'));
    if(!cancelled)status(message+' Saved notes are still available.');
    window.SalaryProDiagnostics?.record('warn','sally.railway_rules.auto_learning.failed',{reason:e?.name==='AbortError'?'timeout':'source_unavailable'});
    return {error:message};
   }finally{if(timer)clearTimeout(timer);if(activeAutoController===controller)activeAutoController=null}
  })();
  try{return await refreshPromise}finally{refreshPromise=null}
 }

 async function research(query){
  if(!sallyOfficialRulesQuestionIsSafe(query)){sallyReply(query,'මෙය පුද්ගලික වැටුප්/සේවා තොරතුරු හෝ හඳුනාගැනීමේ අංක ඇතුළත් විය හැකි නිසා Online Research වෙත යවන්නේ නැහැ. පුද්ගලික වාර්තා Offline Sally තුළම බලන්න.','This may contain personal payroll/service details or identifiers, so it will not be sent for online research. Check personal records using Offline Sally.');return}
  const saved=findSavedForQuestion(query);
  const fresh=saved.length&&saved.every(x=>Date.now()-timestamp(x.lastCheckedAt||x.retrievedAt||x.savedAt)<UPDATE_INTERVAL_MS);
  if(saved.length&&(fresh||autoAllowed()||!researchAllowed()||navigator.onLine===false)){useSaved(query,saved);return}
  if(!researchAllowed()){sallyReply(query,'Railway Rules Research අක්‍රියයි. Sally tools තුළ Internet Research අවසරය සක්‍රිය කර නැවත අහන්න.','Railway Rules Research is off. Enable the Internet Research consent in Sally tools, then ask again.');return}
  if(!sallyOfficialRulesQuestionIsSafe(query)){sallyReply(query,'මෙය පුද්ගලික වැටුප්/සේවා තොරතුරු හෝ හඳුනාගැනීමේ අංක ඇතුළත් විය හැකි නිසා Online Research වෙත යවන්නේ නැහැ. පුද්ගලික වාර්තා Offline Sally තුළම බලන්න.','This may contain personal payroll/service details or identifiers, so it will not be sent for online research. Check personal records using Offline Sally.');return}
  const sources=sallyRailwaySourcesForQuestion(query);if(!sources.length){sallyReply(query,'මෙම ප්‍රශ්නයට ගැළපෙන අනුමත නිල මූලාශ්‍රයක් සකස් කර නැහැ.','No approved official source is configured for this question yet.');return}
  if(activeResearchController)activeResearchController.abort();
  const controller=new AbortController();activeResearchController=controller;
  const stop=document.getElementById('sallyStopBtn');if(stop)stop.classList.remove('hidden');
  sallySetStatus(sallyIsSinhala(query)?'නිල ලේඛන පරීක්ෂා කරමින්…':'Checking approved official sources…');
  let timer=null;
  try{
   timer=setTimeout(()=>controller.abort(),45000);
   const results=await fetchLimited(sources,query,controller.signal,2);
   if(controller.signal.aborted){const e=new Error('Research stopped or timed out');e.name='AbortError';throw e}
   const accepted=results.filter(x=>x.status==='fulfilled').map(x=>x.value),failed=results.length-accepted.length;
   if(!accepted.length)throw new Error('Official source pages could not be retrieved. Check the connection and try again.');
   if(autoAllowed())accepted.forEach(x=>saveOfficial({sourceId:x.id,pageid:x.id,title:x.title,extract:x.extract,url:x.url,language:'official',sourceType:'railway-official',note:x.note,sourceNote:x.note,contentHash:x.contentHash,retrievedAt:x.retrievedAt},null));
   const useCloud=sallyCloudAIEnabled()&&!!user;
   if(useCloud)await sallyAskCloudAI(query,{type:'railway-official-rules',sources:accepted});
   else sallyReply(query,'නිල මූලාශ්‍රවලින් '+accepted.length+'ක් ලබාගත්තා. Gemini Cloud AI වෙනම සක්‍රිය නැති නිසා මම නීති අනුමාන කරලා පිළිතුරක් දෙන්නේ නැහැ. පහත නිල ලේඛන බලන්න.','Retrieved '+accepted.length+' official source(s). I will not guess the legal answer because Gemini Cloud AI is not enabled. Review the official documents below.');
   sallyRenderRailwayRuleSources(query,accepted,!useCloud);
   status('Research complete · '+accepted.length+' source(s) retrieved · '+failed+' unavailable.');
  }catch(e){
   sallyReply(query,'නිල ලේඛන ලබාගැනීමට නොහැකි වුණා: '+String(e?.message||'Network error')+'\nමුල් නිල පිටු සෘජුවම විවෘත කර බලන්න.','Could not retrieve the official documents: '+String(e?.message||'Network error')+'\nOpen the original official pages directly.');
   sallyRenderRailwayRuleSources(query,sources.map(x=>({...x,extract:'',retrievedAt:''})),false);
  }finally{if(timer)clearTimeout(timer);if(activeResearchController===controller)activeResearchController=null;if(stop)stop.classList.add('hidden')}
 }

 function init(){
  const researchToggle=document.getElementById('sallyResearchConsent'),autoToggle=document.getElementById('sallyAutoLearnToggle');
  if(autoToggle){
   autoToggle.checked=autoAllowed();autoToggle.disabled=!researchAllowed();
   autoToggle.addEventListener('change',()=>{
    if(autoToggle.checked){
     if(!researchAllowed()){autoToggle.checked=false;status('Enable official-source research first.');return}
     if(confirm('Allow Sally to check approved official Railway / Transport / Public Administration sources about once every 24 hours when the app is opened or active, and save public extracts on this device? It will not run continuously while the app is closed. No Salary Pro records are sent.')){
      localStorage.setItem(AUTO_KEY,'1');status('Automatic official-source learning enabled. Starting first update…');void refresh({force:true});
     }else{autoToggle.checked=false;localStorage.removeItem(AUTO_KEY)}
    }else{localStorage.removeItem(AUTO_KEY);activeAutoController?.abort();status('Automatic knowledge updates disabled. Existing saved notes remain available.')}
    renderStatus();
   });
  }
  if(researchToggle)researchToggle.addEventListener('change',()=>{if(!researchToggle.checked)localStorage.removeItem(AUTO_KEY);if(autoToggle){autoToggle.disabled=!researchAllowed();autoToggle.checked=autoAllowed()}renderStatus()});
  renderStatus();
  if(installed)return;installed=true;
  document.getElementById('sallyStopBtn')?.addEventListener('click',()=>activeResearchController?.abort());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)maybeRefresh()});
  window.addEventListener('online',maybeRefresh);
  intervalId=setInterval(maybeRefresh,6*60*60*1000);
  setTimeout(maybeRefresh,1800);
 }
 function maybeRefresh(){if(!autoAllowed()||document.hidden||navigator.onLine===false)return;void refresh({force:false})}
 function clearKnowledgeWithAutoOff(){
  if(!confirm('Clear all Sally knowledge notes saved on this device and turn off automatic knowledge updates? This cannot be undone.'))return;
  activeAutoController?.abort();
  [SALLY_KNOWLEDGE_KEY,AUTO_KEY,LAST_SUCCESS_KEY,LAST_ATTEMPT_KEY].forEach(key=>localStorage.removeItem(key));
  const t=document.getElementById('sallyAutoLearnToggle');if(t)t.checked=false;
  status('Saved Sally knowledge cleared. Automatic updates are off.');
  sallyReply('clear knowledge','මෙම උපාංගයේ සුරැකි Sally දැනුම් සටහන් මකා දැමූ අතර ස්වයංක්‍රීය යාවත්කාලීන ද අක්‍රිය කළා.','Saved Sally knowledge notes were cleared and automatic updates were turned off.');
  renderStatus();
 }

 // Override retrieval and saving used by Sally's existing policy-question router.
 window.sallySaveKnowledge=saveOfficial;
 window.sallyResearchRailwayRules=research;
 window.sallyRefreshOfficialKnowledge=refresh;
 window.sallyAutoLearningEnabled=autoAllowed;
 window.sallyInstallAutoLearningTriggers=init;
 window.sallyClearKnowledge=clearKnowledgeWithAutoOff;
 window.sallyRenderAutoKnowledgeStatus=renderStatus;
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
