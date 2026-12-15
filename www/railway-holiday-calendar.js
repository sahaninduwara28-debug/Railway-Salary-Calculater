/* Offline Sri Lanka 2027 Public/Bank/Mercantile/Poya Calendar. */
(function(global){
 'use strict';
 const $=id=>document.getElementById(id),pad=n=>String(n).padStart(2,'0'),dateKey=(y,m,d)=>y+'-'+pad(m+1)+'-'+pad(d);
 const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const names=['January','February','March','April','May','June','July','August','September','October','November','December'];
 let pack=null,month=0,filter='all',selectedDate='';
 const date=value=>{const p=value.split('-').map(Number);return new Date(p[0],p[1]-1,p[2]);};
 const weekend=d=>d.getDay()===0||d.getDay()===6;
 function categories(item){const out=[];if(item.public)out.push('Public');if(item.bank)out.push('Bank');if(item.mercantile)out.push('Mercantile');if(item.poya)out.push('Poya');return out;}
 function weekendItem(d){if(!weekend(d))return null;return {date:dateKey(d.getFullYear(),d.getMonth(),d.getDate()),name:d.getDay()===6?'Saturday – Bank Holiday':'Sunday – Bank Holiday',public:false,bank:true,mercantile:false,poya:false,weekend:true};}
 function filteredItems(){
  const list=(pack.holidays||[]).filter(item=>date(item.date).getMonth()===month&&(filter==='all'||categories(item).includes(filter)));
  if(filter==='all'||filter==='Bank'){
   const known=new Set(list.map(x=>x.date)),last=new Date(pack.year,month+1,0).getDate();
   for(let day=1;day<=last;day++){const d=new Date(pack.year,month,day),w=weekendItem(d);if(w&&!known.has(w.date))list.push(w);}
  }
  return list.sort((a,b)=>a.date.localeCompare(b.date));
 }
 function render(){
  if(!pack)return;
  const grid=$('holidayCalendarGrid'),title=$('holidayCalendarMonthTitle');
  if(title)title.textContent=names[month]+' '+pack.year;if(!grid)return;
  const first=new Date(pack.year,month,1),days=new Date(pack.year,month+1,0).getDate(),offset=(first.getDay()+6)%7;
  let html=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>'<div class="holiday-weekday">'+x+'</div>').join('');
  for(let i=0;i<offset;i++)html+='<div class="holiday-day empty"></div>';
  const dayMap=new Map(pack.holidays.filter(x=>Number(x.date.slice(5,7))===month+1).map(x=>[Number(x.date.slice(8,10)),x]));
  for(let day=1;day<=days;day++){
   const d=new Date(pack.year,month,day),item=dayMap.get(day),w=!item&&weekend(d),cls=['holiday-day'];
   if(item)cls.push(item.poya?'poya':'public-holiday');if(w)cls.push('bank-weekend');if(item?.date===selectedDate)cls.push('selected');
   const marker=item?(item.poya?'Poya':'Public'):w?'Bank':'';
   html+='<button type="button" class="'+cls.join(' ')+'" data-holiday-date="'+dateKey(pack.year,month,day)+'"><span class="holiday-day-number">'+day+'</span>'+(marker?'<small>'+marker+'</small>':'')+'</button>';
  }
  grid.innerHTML=html;
  const rows=filteredItems(),list=$('holidayCalendarList');
  if(list)list.innerHTML=rows.length?rows.map(item=>{
   const d=date(item.date),labels=categories(item).join(' · ')||(item.weekend?'Bank':'');
   return '<button type="button" class="holiday-list-row" data-holiday-date="'+safe(item.date)+'"><span><b>'+safe(d.toLocaleDateString('en-GB',{day:'2-digit',month:'short'}))+'</b><small>'+safe(item.name)+'</small></span><span class="holiday-tags">'+safe(labels)+'</span></button>';
  }).join(''):'<p class="subtle text-sm">No matching official holidays in this month.</p>';
  if($('holidayCalendarCount'))$('holidayCalendarCount').textContent=rows.length+' marked dates';
  if($('holidayCalendarPackStatus'))$('holidayCalendarPackStatus').textContent='Official Ministry calendar · Gazette '+pack.gazette.number+' · Pack '+pack.packVersion+' · Subject to variation.';
 }
 function showSelected(value){
  selectedDate=value;
  const item=pack.holidays.find(x=>x.date===value),d=date(value),w=weekendItem(d),current=item||w,panel=$('holidayCalendarSelected');
  if(!panel)return;
  if(!current){panel.innerHTML='<p class="subtle text-sm">Select a date to view its classification.</p>';return;}
  const labels=categories(current);if(current.weekend)labels.push('Weekend Bank Holiday');
  panel.innerHTML='<b>'+safe(current.name)+'</b><p class="subtle text-xs mt-1">'+safe(value)+'</p><div class="holiday-tags mt-2">'+labels.map(x=>'<span>'+safe(x)+'</span>').join('')+'</div>';render();
 }
 function exportIcs(){
  if(!pack)return;
  const stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  const events=pack.holidays.map(item=>{
   const day=item.date.replace(/-/g,'');
   return ['BEGIN:VEVENT','UID:'+day+'-'+pack.packVersion+'@salarypro.local','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+day,'DTEND;VALUE=DATE:'+day,'SUMMARY:'+item.name.replace(/[,;\\]/g,' '),'DESCRIPTION:Classification: '+categories(item).join(', ')+' (subject to variation)','END:VEVENT'].join('\r\n');
  });
  const blob=new Blob([['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Salary Pro Ultimate//Sri Lanka Holidays//EN','CALSCALE:GREGORIAN',...events,'END:VCALENDAR'].join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='sri-lanka-holidays-'+pack.year+'.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 async function init(){
  if(!$('holidayCalendarGrid')||$('holidayCalendarGrid').dataset.ready==='1')return;
  $('holidayCalendarGrid').dataset.ready='1';
  try{
   const r=await fetch('./data/railway-holidays-2027.json',{cache:'no-store'});if(!r.ok)throw new Error('Holiday pack unavailable: '+r.status);
   pack=await r.json();
   if(pack.schema!=='salary-pro-sri-lanka-holidays/v1'||pack.year!==2027||!Array.isArray(pack.holidays))throw new Error('Unsupported holiday pack.');
   const now=new Date();month=now.getFullYear()===pack.year?now.getMonth():0;
   $('holidayCalendarPrev')?.addEventListener('click',()=>{month=(month+11)%12;render();});
   $('holidayCalendarNext')?.addEventListener('click',()=>{month=(month+1)%12;render();});
   $('holidayCalendarFilter')?.addEventListener('change',e=>{filter=e.target.value;render();});
   $('holidayCalendarExport')?.addEventListener('click',exportIcs);
   $('holidayCalendarGrid')?.addEventListener('click',e=>{const key=e.target?.closest?.('[data-holiday-date]')?.dataset?.holidayDate;if(key)showSelected(key);});
   $('holidayCalendarList')?.addEventListener('click',e=>{const key=e.target?.closest?.('[data-holiday-date]')?.dataset?.holidayDate;if(key)showSelected(key);});
   if($('holidayCalendarSource'))$('holidayCalendarSource').href=pack.sourceUrl;
   render();showSelected(dateKey(pack.year,month,1));
   global.SalaryProDiagnostics?.record?.('info','holiday_calendar.pack_loaded',{year:pack.year,packVersion:pack.packVersion,holidayCount:pack.holidays.length});
  }catch(error){console.error('Public Holiday Calendar:',error);const host=$('holidayCalendarSelected');if(host)host.textContent='The offline holiday pack could not be loaded. Check for an app update.';}
 }
 global.SalaryProHolidayCalendar=Object.freeze({init,render,exportIcs});
})(window);
