/* Lab 01 UI — month-filtered summaries and validated import/export. */
(function(){
 'use strict';
 const $=id=>document.getElementById(id),api=window.SalaryProLab01;
 if(!api)return;
 const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"\'":'&#39;'}[c]));
 const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
 const monthNow=()=>localDate().slice(0,7);
 const uid=()=>globalThis.crypto?.randomUUID?.()||('duty-'+Date.now()+'-'+Math.random().toString(36).slice(2,9));
 function displayStatus(message,error){const el=$('lab01Status');if(el){el.textContent=message||'';el.classList.toggle('text-rose-300',!!error);el.classList.toggle('text-emerald-400',!error);}}
 function render(){
  const filter=$('lab01MonthFilter')?.value||monthNow();
  const all=api.load().slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.start).localeCompare(String(b.start)));
  let active=0,standby=0,invalid=0,filtered=[];
  all.forEach(row=>{try{const minutes=api.interval(row).netMinutes;if(!filter||String(row.date).startsWith(filter)){filtered.push(row);if(row.type==='standby')standby+=minutes;else active+=minutes;}}catch(_){invalid++;}});
  const stats=$('lab01Stats');
  if(stats)stats.innerHTML=
   '<div class="card p-3"><small class="subtle">Active · selected month</small><b class="block text-xl">'+api.hours(active)+' h</b></div>'+
   '<div class="card p-3"><small class="subtle">Standby · selected month</small><b class="block text-xl">'+api.hours(standby)+' h</b></div>'+
   '<div class="card p-3"><small class="subtle">Entries · selected month</small><b class="block text-xl">'+filtered.length+'</b></div>';
  const tbody=$('lab01Rows');
  if(tbody)tbody.innerHTML=filtered.length?filtered.map(row=>{
   let net='—';try{net=api.hours(api.interval(row).netMinutes)+' h';}catch(_){}
   return '<tr><td>'+safe(row.date)+'</td><td>'+safe(row.type==='standby'?'Standby':'Active')+'</td><td>'+safe(row.start)+'</td><td>'+safe(row.end)+'</td><td>'+safe(row.breakMinutes)+' min</td><td>'+net+'</td><td><button class="btn text-xs" data-delete="'+safe(row.id)+'" type="button">Delete</button></td></tr>';
  }).join(''):'<tr><td colspan="7" class="subtle text-center p-4">No duty entries for this month yet.</td></tr>';
  const monthLabel=$('lab01MonthSummary');
  if(monthLabel)monthLabel.textContent=filter?'Showing '+filter+' · '+filtered.length+' record(s)':'Showing all months · '+all.length+' record(s)';
  const weekValue=$('lab01WeekDate')?.value||localDate();
  const weekAnchor=new Date(weekValue+'T12:00:00');
  const weekStart=new Date(weekAnchor);weekStart.setDate(weekAnchor.getDate()-(weekAnchor.getDay()+6)%7);
  const weekEnd=new Date(weekStart);weekEnd.setDate(weekStart.getDate()+6);
  const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const fromWeek=dateKey(weekStart),toWeek=dateKey(weekEnd);
  let weekActive=0,weekStandby=0;
  all.forEach(row=>{try{api.splitByDay(row).forEach(part=>{if(part.date>=fromWeek&&part.date<=toWeek){if(part.type==='standby')weekStandby+=part.minutes;else weekActive+=part.minutes;}});}catch(_){}});
  const weekLabel=$('lab01WeekSummary');
  if(weekLabel)weekLabel.textContent='Week '+fromWeek+' to '+toWeek+' · Active '+api.hours(weekActive)+' h · Standby '+api.hours(weekStandby)+' h.';
  const total=$('lab01AllTimeSummary');
  if(total){
   let tActive=0,tStandby=0;all.forEach(r=>{try{const n=api.interval(r).netMinutes;r.type==='standby'?tStandby+=n:tActive+=n;}catch(_){}});
   total.textContent='All-time totals: Active '+api.hours(tActive)+' h · Standby '+api.hours(tStandby)+' h · '+all.length+' records.';
  }
  const status=$('lab01StorageStatus');
  if(status)status.textContent=api.usesProtectedStorage()?'Protected Salary Pro storage · Master Password encryption applies when enabled.':'Standalone local storage only.';
  if(invalid)displayStatus(invalid+' damaged record(s) hidden from totals. Export/recovery review is recommended.',true);
 }
 async function refresh(){
  try{const migrated=await api.migrateLegacy();render();if(migrated.migrated)displayStatus('Moved '+migrated.count+' older duty record(s) into Salary Pro protected storage.',false);}
  catch(error){render();displayStatus(error.message,true);}
 }
 async function saveRow(event){
  event.preventDefault();
  const form=$('lab01Form');
  const data=new FormData(form);
  const row={id:uid(),date:data.get('date'),start:data.get('start'),end:data.get('end'),breakMinutes:Number(data.get('breakMinutes')),breakStart:data.get('breakStart')||'',type:data.get('type'),note:data.get('note')||''};
  try{
   const rows=api.load();api.validate(rows,row);await api.save([...rows,row]);
   form.reset();$('lab01Break').value='30';$('lab01Date').value=localDate();$('lab01Start').value='08:00';$('lab01End').value='16:00';
   render();displayStatus('Duty entry saved and verified.',false);
  }catch(error){displayStatus(error.message,true);}
 }
 async function deleteRow(recordId){
  const current=api.load();
  try{await api.save(current.filter(row=>row.id!==recordId));render();displayStatus('Duty entry removed.',false);}
  catch(error){displayStatus(error.message,true);}
 }
 function exportRows(){
  const payload={schema:'salary-pro-lab01/v2',exportedAt:new Date().toISOString(),records:api.load()};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='salary-pro-duty-roster.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function importRows(event){
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  try{
   if(file.size>5*1024*1024)throw Error('Duty roster backup is too large (maximum 5 MB).');
   const data=JSON.parse(await file.text());
   if(!['salary-pro-lab01/v1','salary-pro-lab01/v2'].includes(data.schema))throw Error('Unsupported duty roster backup format.');
   const rows=api.validateImportRecords(data.records);
   await api.save(rows);render();displayStatus('Imported '+rows.length+' validated duty record(s).',false);
  }catch(error){displayStatus('Import failed. Existing data was not changed. '+error.message,true);}
 }
 async function clearRows(){
  if(!confirm('Clear all Lab 01 duty records from this Salary Pro profile? This does not affect attendance or OT records.'))return;
  try{await api.save([]);render();displayStatus('Duty roster records cleared.',false);}
  catch(error){displayStatus(error.message,true);}
 }
 function bind(){
  const form=$('lab01Form');if(!form||form.dataset.wired==='1')return;form.dataset.wired='1';
  if($('lab01Date')&&!$('lab01Date').value)$('lab01Date').value=localDate();
  if($('lab01WeekDate')&&!$('lab01WeekDate').value)$('lab01WeekDate').value=localDate();
  $('lab01MonthFilter')?.addEventListener('change',render);
  $('lab01WeekDate')?.addEventListener('change',render);
  form.addEventListener('submit',saveRow);
  $('lab01Rows')?.addEventListener('click',event=>{const record=event.target?.closest?.('[data-delete]')?.dataset?.delete;if(record)deleteRow(record);});
  $('lab01Export')?.addEventListener('click',exportRows);
  $('lab01Import')?.addEventListener('change',importRows);
  $('lab01Clear')?.addEventListener('click',clearRows);
  globalThis.addEventListener?.('salarypro:state-ready',refresh);
  refresh();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})();
