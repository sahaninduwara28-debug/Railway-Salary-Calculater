(function(){
 'use strict';
 const $=id=>document.getElementById(id), api=window.SalaryProLab01;
 if(!api)return;
 const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function render(){
  const rows=api.load().sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));
  let active=0,standby=0,invalid=[];
  rows.forEach(r=>{try{const n=api.interval(r).netMinutes;(r.type==='standby'?standby+=n:active+=n)}catch(e){invalid.push(e.message)}});
  $('lab01Stats').innerHTML='<div class="card p-3"><small class="subtle">Active duty</small><b class="block text-xl">'+api.hours(active)+' h</b></div><div class="card p-3"><small class="subtle">Standby</small><b class="block text-xl">'+api.hours(standby)+' h</b></div><div class="card p-3"><small class="subtle">Entries</small><b class="block text-xl">'+rows.length+'</b></div>';
  $('lab01Rows').innerHTML=rows.length?rows.map(r=>'<tr><td>'+safe(r.date)+'</td><td>'+safe(r.type==='standby'?'Standby':'Active')+'</td><td>'+safe(r.start)+'</td><td>'+safe(r.end)+'</td><td>'+safe(r.breakMinutes)+' min</td><td>'+api.hours(api.interval(r).netMinutes)+' h</td><td><button class="btn text-xs" data-delete="'+safe(r.id)+'" type="button">Delete</button></td></tr>').join(''):'<tr><td colspan="7" class="subtle text-center p-4">No duty entries yet.</td></tr>';
  $('lab01Status').textContent=invalid.length?invalid.join('; '):'Saved locally on this device. No cloud upload.';
 }
 $('lab01Form').addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.currentTarget),r={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),date:f.get('date'),start:f.get('start'),end:f.get('end'),breakMinutes:Number(f.get('breakMinutes')),breakStart:f.get('breakStart')||'',type:f.get('type'),note:f.get('note')||''};try{api.validate(api.load(),r);const rows=api.load();rows.push(r);api.save(rows);e.currentTarget.reset();$('lab01Break').value='30';$('lab01Status').textContent='Duty entry saved.';render()}catch(err){$('lab01Status').textContent=err.message}});
 $('lab01Rows').addEventListener('click',e=>{const id=e.target?.dataset?.delete;if(!id)return;api.save(api.load().filter(x=>x.id!==id));render()});
 $('lab01Export').addEventListener('click',()=>{const blob=new Blob([JSON.stringify({schema:'salary-pro-lab01/v1',exportedAt:new Date().toISOString(),records:api.load()},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='salary-pro-duty-roster.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)});
 $('lab01Import').addEventListener('change',async e=>{try{const data=JSON.parse(await e.target.files[0].text());if(data.schema!=='salary-pro-lab01/v1'||!Array.isArray(data.records))throw Error('Unsupported backup');data.records.forEach(r=>api.validate([],r));api.save(data.records);render();$('lab01Status').textContent='Backup imported.'}catch(err){$('lab01Status').textContent='Import failed: '+err.message}e.target.value=''});
 $('lab01Clear').addEventListener('click',()=>{if(confirm('Clear all Lab 01 duty records on this device?')){api.save([]);render()}});
 render();
})();