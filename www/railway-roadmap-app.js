/* Salary Pro Roadmap App — local saved planning tools and offline Railway career research. */
(function(global){
 'use strict';
 const $=id=>document.getElementById(id),engine=global.SalaryProRoadmapEngine;
 const safe=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=v=>'Rs. '+Number(v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 const uid=()=>global.crypto?.randomUUID?.()||('road-'+Date.now()+'-'+Math.random().toString(36).slice(2,9));
 let careerData=null,masterData=null,lastLeave=null,lastArrears=null;
 function appState(){try{return typeof state!=='undefined'?state:null;}catch(_){return null;}}
 async function saveField(field,rows){
  const s=appState();if(!s)throw new Error('Salary Pro data is not ready yet.');
  const previous=s[field];s[field]=rows;
  try{
   if(typeof persistAndConfirm!=='function'||!await persistAndConfirm())throw new Error('The secure local save could not be confirmed. No record was added.');
   global.SalaryProDiagnostics?.record?.('info','roadmap.local_record.saved',{recordType:field,count:rows.length});
  }catch(error){s[field]=previous;throw error;}
 }
 function status(id,message,error){const node=$(id);if(node){node.textContent=message||'';node.classList.toggle('text-rose-300',!!error);node.classList.toggle('text-emerald-400',!error);}}
 const leaveTitle={casual:'Casual Leave',medical:'Medical Leave',vacation:'Vacation / Annual Leave',lieu:'Lieu Leave',short:'Short Leave'};
 function leaveInput(){return {leaveType:$('leavePlannerType')?.value||'casual',startDate:$('leavePlannerStart')?.value||'',endDate:$('leavePlannerEnd')?.value||'',chargeableDays:$('leavePlannerDays')?.value||'',manualBalance:$('leavePlannerManualBalance')?.value??'',note:$('leavePlannerNote')?.value||''};}
 function renderLeavePlans(){
  const host=$('leavePlannerSaved');if(!host)return;const rows=(appState()?.leavePlans||[]).slice().sort((a,b)=>String(a.startDate).localeCompare(String(b.startDate)));
  host.innerHTML=rows.length?rows.map(row=>'<div class="roadmap-record"><div><b>'+safe(leaveTitle[row.leaveType]||row.leaveType)+'</b><small>'+safe(row.startDate)+' → '+safe(row.endDate)+' · '+safe(row.chargeableDays)+' days</small><p>'+safe(row.note||'Planning note only')+'</p></div><button class="btn text-xs" type="button" data-leave-delete="'+safe(row.id)+'">Remove</button></div>').join(''):'<p class="subtle text-sm">No saved leave plans yet.</p>';
 }
 function previewLeave(){
  try{
   const s=appState();if(!s)throw new Error('Salary Pro is still starting.');
   const r=engine.previewLeave(leaveInput(),s.entries||[],s.settings||{});lastLeave=r;
   const balance=r.remainingBefore==null?'<p class="subtle text-xs mt-2">No quota is assumed for this category. Enter an approved manual balance for a projection.</p>':'<div class="roadmap-metrics"><div><small>Known balance before plan</small><b>'+r.remainingBefore.toFixed(2)+' days</b></div><div><small>Projected after plan</small><b class="'+(r.exceedsKnownBalance?'text-rose-300':'')+'">'+r.remainingAfter.toFixed(2)+' days</b></div></div>';
   if($('leavePlannerResult'))$('leavePlannerResult').innerHTML='<div class="roadmap-metrics"><div><small>Category</small><b>'+safe(leaveTitle[r.leaveType])+'</b></div><div><small>Chargeable days</small><b>'+r.chargeableDays.toFixed(2)+'</b></div></div>'+balance+'<p class="subtle text-xs mt-3">'+safe(r.note)+'</p><p class="roadmap-warning mt-2">Preview only. This does not create an attendance entry or submit a leave application.</p>';
   $('leavePlannerSave')?.removeAttribute('disabled');status('leavePlannerStatus','Preview ready. Review roster and chargeable days before saving.',false);return r;
  }catch(e){lastLeave=null;$('leavePlannerSave')?.setAttribute('disabled','disabled');if($('leavePlannerResult'))$('leavePlannerResult').innerHTML='<p class="text-rose-300 text-sm">'+safe(e.message)+'</p>';status('leavePlannerStatus',e.message,true);return null;}
 }
 async function saveLeave(){
  const r=lastLeave||previewLeave();if(!r)return;
  try{
   const s=appState(),rows=(s.leavePlans||[]).slice(),i=leaveInput();
   rows.push({id:uid(),createdAt:new Date().toISOString(),leaveType:r.leaveType,startDate:r.startDate,endDate:r.endDate,chargeableDays:r.chargeableDays,note:i.note,balanceBefore:r.remainingBefore,balanceAfter:r.remainingAfter,status:'planned'});
   await saveField('leavePlans',rows);renderLeavePlans();status('leavePlannerStatus','Leave plan saved locally and verified. It remains separate from Attendance.',false);
  }catch(e){status('leavePlannerStatus',e.message,true);}
 }
 async function deleteLeave(recordId){
  const s=appState();if(!s)return;
  try{await saveField('leavePlans',(s.leavePlans||[]).filter(x=>x.id!==recordId));renderLeavePlans();status('leavePlannerStatus','Planning note removed.',false);}
  catch(e){status('leavePlannerStatus',e.message,true);}
 }
 function arrearsInput(){return {oldBasic:$('arrearsOldBasic')?.value||'',newBasic:$('arrearsNewBasic')?.value||'',effectiveMonth:$('arrearsEffectiveMonth')?.value||'',arrearsThroughMonth:$('arrearsThroughMonth')?.value||'',alreadyPaid:$('arrearsAlreadyPaid')?.value||'0'};}
 function renderArrears(){
  const host=$('arrearsSavedScenarios');if(!host)return;const rows=(appState()?.salaryArrearsScenarios||[]).slice().reverse();
  host.innerHTML=rows.length?rows.map(r=>'<div class="roadmap-record"><div><b>'+safe(r.fromMonth)+' → '+safe(r.toMonth)+'</b><small>'+money(r.oldBasic)+' → '+money(r.newBasic)+' · '+r.months+' months</small><p>Estimated outstanding: '+money(r.estimatedOutstanding)+'</p></div><button type="button" class="btn text-xs" data-arrears-delete="'+safe(r.id)+'">Remove</button></div>').join(''):'<p class="subtle text-sm">No saved arrears scenarios yet.</p>';
 }
 function previewArrears(){
  try{
   const r=engine.estimateArrears(arrearsInput());lastArrears=r;
   if($('arrearsResult'))$('arrearsResult').innerHTML='<div class="roadmap-metrics"><div><small>Monthly basic difference</small><b>'+money(r.monthlyDifference)+'</b></div><div><small>Arrears months</small><b>'+r.months+'</b></div><div><small>Gross difference</small><b>'+money(r.grossDifference)+'</b></div><div><small>Already paid</small><b>'+money(r.alreadyPaid)+'</b></div></div><div class="roadmap-total"><small>Estimated outstanding</small><strong>'+money(r.estimatedOutstanding)+'</strong></div>'+(r.isOverpaid?'<p class="roadmap-warning mt-2">Already-paid amount exceeds this scenario by '+money(r.creditIfOverpaid)+'. Review actual pay records.</p>':'')+'<p class="subtle text-xs mt-2">'+safe(r.note)+'</p>';
   $('arrearsSave')?.removeAttribute('disabled');status('arrearsStatus','Scenario calculated. Salary Settings were not changed.',false);return r;
  }catch(e){lastArrears=null;$('arrearsSave')?.setAttribute('disabled','disabled');if($('arrearsResult'))$('arrearsResult').innerHTML='<p class="text-rose-300 text-sm">'+safe(e.message)+'</p>';status('arrearsStatus',e.message,true);return null;}
 }
 async function saveArrears(){
  const r=lastArrears||previewArrears();if(!r)return;
  try{const s=appState(),rows=(s.salaryArrearsScenarios||[]).slice();rows.push({id:uid(),createdAt:new Date().toISOString(),...r});await saveField('salaryArrearsScenarios',rows);renderArrears();status('arrearsStatus','Scenario saved locally and verified. No payroll values were changed.',false);}
  catch(e){status('arrearsStatus',e.message,true);}
 }
 async function deleteArrears(recordId){const s=appState();if(!s)return;try{await saveField('salaryArrearsScenarios',(s.salaryArrearsScenarios||[]).filter(x=>x.id!==recordId));renderArrears();}catch(e){status('arrearsStatus',e.message,true);}}
 function loadMT2Reference(){
  $('arrearsOldBasic').value='47834';$('arrearsNewBasic').value='50630';$('arrearsEffectiveMonth').value='2027-01';$('arrearsThroughMonth').value='2027-01';$('arrearsAlreadyPaid').value='0';previewArrears();
 }
 async function loadCareerData(){
  if(careerData)return careerData;
  const response=await fetch('./data/railway-career-reference-v1.2.3.gz.b64',{cache:'no-store'});if(!response.ok)throw new Error('Career Research package unavailable: '+response.status);
  if(typeof DecompressionStream!=='function')throw new Error('Android System WebView needs gzip decompression support.');
  const encoded=(await response.text()).trim(),binary=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  const stream=new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip'));
  careerData=JSON.parse(await new Response(stream).text());
  if(careerData.version!=='1.2.3'||!Array.isArray(careerData.promotion_paths)||!Array.isArray(careerData.recruitment_register))throw new Error('Unsupported Career Research data package.');
  const salaryTools=global.SalaryProRailwaySalaryTools;
  if(!salaryTools||typeof salaryTools.loadDatabase!=='function')throw new Error('Canonical Railway Research Database is not available.');
  masterData=await salaryTools.loadDatabase();
  if(masterData.version!=='1.2.3'||!Array.isArray(masterData.historical_role_register)||!Array.isArray(masterData.staffing_snapshot_2024_12_31))throw new Error('Canonical Railway Research Database is missing historical or staffing records.');
  return careerData;
 }
 function renderCareerEvents(){
  const host=$('careerHistoryRows');if(!host)return;
  const rows=(appState()?.careerHistory||[]).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))),today=new Date().toISOString().slice(0,10);
  const upcoming=rows.filter(r=>r.reminderDate&&r.reminderDate>=today).sort((a,b)=>a.reminderDate.localeCompare(b.reminderDate));
  if($('careerReminderSummary'))$('careerReminderSummary').textContent=upcoming.length?upcoming.length+' upcoming reminder(s) · next '+upcoming[0].reminderDate:'No upcoming reminders saved.';
  host.innerHTML=rows.length?rows.map(r=>'<div class="roadmap-record"><div><b>'+safe(r.title)+'</b><small>'+safe(r.date)+' · '+safe(r.typeLabel)+'</small>'+(r.grade?'<p>Grade: '+safe(r.grade)+'</p>':'')+(r.note?'<p>'+safe(r.note)+'</p>':'')+(r.reminderDate?'<p class="career-reminder">Reminder: '+safe(r.reminderDate)+'</p>':'')+'</div><button type="button" class="btn text-xs" data-career-delete="'+safe(r.id)+'">Remove</button></div>').join(''):'<p class="subtle text-sm">No service milestones saved. Add appointment, training, Efficiency Bar or promotion records.</p>';
 }
 async function saveCareer(){
  try{
   const record={id:uid(),date:$('careerEventDate')?.value||'',type:$('careerEventType')?.value||'other',typeLabel:$('careerEventType')?.selectedOptions?.[0]?.textContent||'Other',title:$('careerEventTitle')?.value?.trim()||'',grade:$('careerEventGrade')?.value?.trim()||'',reminderDate:$('careerReminderDate')?.value||'',note:$('careerEventNote')?.value?.trim()||''};
   engine.validateCareerEvent(record);
   const s=appState(),rows=(s.careerHistory||[]).slice();rows.push(record);await saveField('careerHistory',rows);
   ['careerEventTitle','careerEventGrade','careerReminderDate','careerEventNote'].forEach(key=>{if($(key))$(key).value='';});
   renderCareerEvents();status('careerHistoryStatus','Service milestone saved and verified locally. Grade and salary calculations were not changed.',false);
  }catch(e){status('careerHistoryStatus',e.message,true);}
 }
 async function deleteCareer(recordId){const s=appState();if(!s)return;try{await saveField('careerHistory',(s.careerHistory||[]).filter(x=>x.id!==recordId));renderCareerEvents();}catch(e){status('careerHistoryStatus',e.message,true);}}
 const title=v=>String(v||'').replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
 function sourceLinks(ids){
  if(!Array.isArray(ids)||!ids.length)return '<small class="subtle">No source ID recorded.</small>';
  return '<div class="career-sources">'+ids.map(id=>{const s=careerData.sources?.find(x=>x.id===id);return s?.url?'<a href="'+safe(s.url)+'" target="_blank" rel="noopener noreferrer">'+safe(id)+' ↗</a>':'<span>'+safe(id)+'</span>';}).join(' · ')+'</div>';
 }
 function card(name,sub,statusText,details,ids){
  return '<article class="career-reference-card"><div class="flex items-start justify-between gap-2"><b>'+safe(name)+'</b><span class="career-status">'+safe(title(statusText))+'</span></div><small>'+safe(sub||'')+'</small>'+(details?'<p>'+safe(details)+'</p>':'')+sourceLinks(ids)+'</article>';
 }
 function renderCareerResearch(){
  const host=$('careerResearchRows');if(!host||!careerData)return;
  const type=$('careerResearchType')?.value||'promotions',q=($('careerResearchSearch')?.value||'').trim().toLowerCase();
  let rows=[],html='';
  if(type==='promotions'){
   rows=careerData.promotion_paths.filter(r=>JSON.stringify(r).toLowerCase().includes(q));
   html=rows.map(r=>card(Array.isArray(r.to_role)?r.to_role.join(' / '):r.to_role,'From: '+(r.from_roles||[]).join(', '),r.status,r.condition_summary,r.source_ids)).join('');
  }else if(type==='recruitment'){
   rows=careerData.recruitment_register.filter(r=>JSON.stringify(r).toLowerCase().includes(q));
   html=rows.map(r=>card(r.post_id,[r.notice_date,r.process,r.grade,r.vacancies==null?'Vacancies not stated':r.vacancies+' vacancies'].filter(Boolean).join(' · '),r.status,'Source-controlled notice record. Vacancy and grade details are not necessarily current.',r.source_ids)).join('');
  }else if(type==='training'){
   rows=careerData.training_programmes.filter(r=>JSON.stringify(r).toLowerCase().includes(q));
   html=rows.map(r=>card(r.programme_name+' · '+r.year,r.institution,r.status,r.limitations,r.source_ids)).join('');
  }else if(type==='historical'){
   rows=(masterData?.historical_role_register||[]).filter(r=>JSON.stringify(r).toLowerCase().includes(q));
   html=rows.map(r=>card(r.name_en||r.name,'Historical evidence · '+(r.evidence_year||'Year not stated'),r.status,(r.notes||'Historical record only. Not proof of current cadre, grade or salary.')+(r.grade?' · Grade recorded: '+r.grade:''),r.source_ids)).join('');
  }else if(type==='staffing'){
   rows=(masterData?.staffing_snapshot_2024_12_31||[]).filter(r=>JSON.stringify(r).toLowerCase().includes(q));
   html=rows.map(r=>card(r.department, 'Staffing snapshot · 31 December 2024', 'Historical headcount', Number(r.employees||0).toLocaleString('en-US')+' employees. This is a historical staffing figure, not current vacancies or current headcount.', ['S04'])).join('');
  }else{
   rows=careerData.known_gaps.filter(r=>JSON.stringify(r).toLowerCase().includes(q));
   html=rows.map(r=>card(r.topic,r.gap_id+' · '+(r.related_posts||''),r.priority,(r.current_evidence||'')+' Next: '+(r.next_action||''),[])).join('');
  }
  host.innerHTML=html||'<p class="subtle text-sm">No matching reference records.</p>';
  if($('careerResearchStatus'))$('careerResearchStatus').textContent='Research v'+careerData.version+' · verified as of '+careerData.verified_as_of+' · '+rows.length+' record(s) · reference only. Historical/staffing data comes from the canonical database.';
 }
 async function initCareerReference(){
  renderCareerEvents();
  if(careerData){renderCareerResearch();return;}
  try{await loadCareerData();renderCareerResearch();}
  catch(error){const host=$('careerResearchRows');if(host)host.textContent='Career Research pack could not be loaded offline. '+error.message;}
 }
 function showCareerTab(tab){
  document.querySelectorAll('[data-career-tab]').forEach(b=>b.classList.toggle('active',b.dataset.careerTab===tab));
  $('careerHistoryPane')?.classList.toggle('hidden',tab!=='history');$('careerResearchPane')?.classList.toggle('hidden',tab!=='research');
  if(tab==='research')initCareerReference();else renderCareerEvents();
 }
 function bind(){
  if($('leavePlannerPreview')?.dataset.wired)return;
  const wire=(id,event,fn)=>$(id)?.addEventListener(event,fn);
  if($('leavePlannerPreview'))$('leavePlannerPreview').dataset.wired='1';
  wire('leavePlannerPreview','click',previewLeave);wire('leavePlannerSave','click',saveLeave);
  wire('leavePlannerSaved','click',e=>{const id=e.target?.closest?.('[data-leave-delete]')?.dataset?.leaveDelete;if(id)deleteLeave(id);});
  wire('leavePlannerOpenEntries','click',()=>global.tab?.('entries'));
  wire('arrearsCalculate','click',previewArrears);wire('arrearsSave','click',saveArrears);wire('arrearsUseMT2Reference','click',loadMT2Reference);
  wire('arrearsSavedScenarios','click',e=>{const id=e.target?.closest?.('[data-arrears-delete]')?.dataset?.arrearsDelete;if(id)deleteArrears(id);});
  wire('careerEventSave','click',saveCareer);wire('careerHistoryRows','click',e=>{const id=e.target?.closest?.('[data-career-delete]')?.dataset?.careerDelete;if(id)deleteCareer(id);});
  wire('careerResearchType','change',renderCareerResearch);wire('careerResearchSearch','input',renderCareerResearch);
  document.querySelectorAll('[data-career-tab]').forEach(b=>b.addEventListener('click',()=>showCareerTab(b.dataset.careerTab)));
  renderLeavePlans();renderArrears();renderCareerEvents();
 }
 global.SalaryProRoadmapApp=Object.freeze({initCareerReference,renderCareerEvents,renderLeavePlans,renderArrearsScenarios:renderArrears,runLeavePreview:previewLeave,runArrearsPreview:previewArrears,showCareerTab,bind});
 global.addEventListener('salarypro:roadmap-pages-ready',bind);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})(window);
