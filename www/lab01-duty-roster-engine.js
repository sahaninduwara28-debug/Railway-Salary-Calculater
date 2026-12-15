/* Salary Pro Lab 01 — isolated duty roster with protected app-state storage. */
(function(g){
 'use strict';
 const STORE='salaryProLab01RosterV1';
 const copy=value=>JSON.parse(JSON.stringify(value||[]));
 const hasAppState=()=>{try{return typeof state!=='undefined'&&state&&Array.isArray(state.entries);}catch(_){return false;}};
 const mins=t=>{if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(t||''))throw Error('Invalid time');const [h,m]=t.split(':').map(Number);return h*60+m;};
 const dateOK=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(d||'');if(!m)return false;const y=Number(m[1]),mo=Number(m[2]),day=Number(m[3]),v=new Date(y,mo-1,day);return v.getFullYear()===y&&v.getMonth()===mo-1&&v.getDate()===day;};
 function interval(x){
  if(!dateOK(x.date))throw Error('Valid duty date is required');
  const start=mins(x.start),end=mins(x.end);
  let s=Date.parse(x.date+'T00:00:00')+start*60000,e=Date.parse(x.date+'T00:00:00')+end*60000;
  if(end<=start)e+=86400000;
  const br=Math.max(0,Math.floor(Number(x.breakMinutes)||0));
  if(br>Math.floor((e-s)/60000))throw Error('Break cannot exceed shift duration');
  let bs=null;
  if(x.breakStart){bs=Date.parse(x.date+'T00:00:00')+mins(x.breakStart)*60000;if(bs<s)bs+=86400000;if(bs+br*60000>e)throw Error('Break time is outside this duty');}
  return {start:s,end:e,breakStart:bs,breakMinutes:br,netMinutes:(e-s)/60000-br};
 }
 function validate(records,candidate,skipId){
  const a=interval(candidate);
  for(const r of records){if(r.id===skipId)continue;const b=interval(r);if(a.start<b.end&&b.start<a.end)throw Error('Duty overlaps an existing entry');}
  return a;
 }
 function validateImportRecords(records){
  if(!Array.isArray(records)||records.length>5000)throw Error('Backup must contain no more than 5,000 duty entries.');
  const accepted=[],ids=new Set();
  for(let i=0;i<records.length;i++){
   const row=records[i];
   if(!row||typeof row!=='object'||Array.isArray(row))throw Error('Invalid duty record at row '+(i+1)+'.');
   const id=String(row.id||'');
   if(!id||id.length>100||ids.has(id))throw Error('Missing or duplicate duty record ID at row '+(i+1)+'.');
   if(!['active','standby'].includes(row.type))throw Error('Invalid duty category at row '+(i+1)+'.');
   validate(accepted,row);
   ids.add(id);accepted.push({...row});
  }
  return accepted;
 }
 function load(){
  if(hasAppState())return copy(Array.isArray(state.lab01DutyRecords)?state.lab01DutyRecords:[]);
  try{const value=JSON.parse(localStorage.getItem(STORE)||'[]');return Array.isArray(value)?copy(value):[];}catch(_){return [];}
 }
 async function save(rows){
  if(!Array.isArray(rows))throw Error('Duty records must be an array.');
  const clean=copy(rows);
  if(hasAppState()){
   const previous=state.lab01DutyRecords;
   state.lab01DutyRecords=clean;
   try{
    if(typeof persistAndConfirm!=='function')throw Error('Salary Pro save service is not ready.');
    const ok=await persistAndConfirm();
    if(!ok)throw Error('Duty roster save could not be confirmed in the secure app storage.');
    return true;
   }catch(error){state.lab01DutyRecords=previous;throw error;}
  }
  localStorage.setItem(STORE,JSON.stringify(clean));
  const check=JSON.parse(localStorage.getItem(STORE)||'null');
  if(!Array.isArray(check)||JSON.stringify(check)!==JSON.stringify(clean))throw Error('Duty roster local save verification failed.');
  return true;
 }
 async function migrateLegacy(){
  if(!hasAppState())return {migrated:false,reason:'standalone'};
  const raw=localStorage.getItem(STORE);
  if(!raw)return {migrated:false,reason:'none'};
  let old;
  try{old=JSON.parse(raw);}catch(_){throw Error('Legacy duty roster backup is damaged. Export/copy it before clearing the old storage.');}
  const verified=validateImportRecords(old);
  const current=load();
  if(current.length){
   const same=JSON.stringify(current)===JSON.stringify(verified);
   if(!same)throw Error('Both protected and older local duty records exist. Export both before merging; legacy data was left untouched.');
   localStorage.removeItem(STORE);
   return {migrated:false,reason:'already-present'};
  }
  await save(verified);
  const check=load();
  if(JSON.stringify(check)!==JSON.stringify(verified))throw Error('The migrated duty records could not be verified. The original backup was retained.');
  localStorage.removeItem(STORE);
  return {migrated:true,count:verified.length};
 }
 function hours(n){return (n/60).toFixed(2);}
 function splitByDay(row){
  const value=interval(row),out=[];let cursor=value.start;
  while(cursor<value.end){
   const dayEnd=new Date(cursor);dayEnd.setHours(24,0,0,0);
   const stop=Math.min(value.end,dayEnd.getTime());
   let gross=stop-cursor,br=0;
   if(value.breakStart!==null){const bs=value.breakStart,be=bs+value.breakMinutes*60000;br=Math.max(0,Math.min(stop,be)-Math.max(cursor,bs));}
   out.push({date:(()=>{const d=new Date(cursor);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')})(),minutes:gross/60000-br/60000,type:row.type||'active'});
   cursor=stop;
  }
  if(value.breakStart===null&&value.breakMinutes){let remaining=value.breakMinutes;for(let i=out.length-1;i>=0&&remaining>0;i--){const n=Math.min(out[i].minutes,remaining);out[i].minutes-=n;remaining-=n;}}
  return out;
 }
 g.SalaryProLab01={STORE,load,save,migrateLegacy,interval,validate,validateImportRecords,splitByDay,hours,usesProtectedStorage:hasAppState};
})(window);
