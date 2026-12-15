/* Salary Pro Lab 01 — isolated local duty-roster engine. No payroll rules are assumed. */
(function(g){
 'use strict';
 const STORE='salaryProLab01RosterV1';
 const mins=t=>{if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(t||''))throw Error('Invalid time');const [h,m]=t.split(':').map(Number);return h*60+m};
 const dateOK=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(d||'');if(!m)return false;const y=Number(m[1]),mo=Number(m[2]),day=Number(m[3]),v=new Date(y,mo-1,day);return v.getFullYear()===y&&v.getMonth()===mo-1&&v.getDate()===day};
 function interval(x){
  if(!dateOK(x.date))throw Error('Valid duty date is required');
  const start=mins(x.start),end=mins(x.end);let s=Date.parse(x.date+'T00:00:00')+start*60000,e=Date.parse(x.date+'T00:00:00')+end*60000;
  if(end<=start)e+=86400000;
  const br=Math.max(0,Math.floor(Number(x.breakMinutes)||0));
  if(br>Math.floor((e-s)/60000))throw Error('Break cannot exceed shift duration');
  let bs=null;if(x.breakStart){bs=Date.parse(x.date+'T00:00:00')+mins(x.breakStart)*60000;if(bs<s)bs+=86400000;if(bs+br*60000>e)throw Error('Break time is outside this duty');}
  return {start:s,end:e,breakStart:bs,breakMinutes:br,netMinutes:(e-s)/60000-br};
 }
 function validate(records,candidate,skipId){
  const a=interval(candidate);for(const r of records){if(r.id===skipId)continue;const b=interval(r);if(a.start<b.end&&b.start<a.end)throw Error('Duty overlaps an existing entry');}
  return a;
 }
 function load(){try{const v=JSON.parse(localStorage.getItem(STORE)||'[]');return Array.isArray(v)?v:[]}catch(_){return []}}
 function save(rows){localStorage.setItem(STORE,JSON.stringify(rows))}
 function hours(n){return (n/60).toFixed(2)}
 function splitByDay(row){const v=interval(row),out=[];let cursor=v.start;while(cursor<v.end){const dayEnd=new Date(cursor);dayEnd.setHours(24,0,0,0);const stop=Math.min(v.end,dayEnd.getTime());let gross=stop-cursor,br=0;if(v.breakStart!==null){const bs=v.breakStart,be=bs+v.breakMinutes*60000;br=Math.max(0,Math.min(stop,be)-Math.max(cursor,bs));}out.push({date:(()=>{const d=new Date(cursor);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')})(),minutes:gross/60000-br/60000,type:row.type||'active'});cursor=stop;}if(v.breakStart===null&&v.breakMinutes){let remaining=v.breakMinutes;for(let i=out.length-1;i>=0&&remaining>0;i--){const n=Math.min(out[i].minutes,remaining);out[i].minutes-=n;remaining-=n;}}return out}
 g.SalaryProLab01={STORE,load,save,interval,validate,splitByDay,hours};
})(window);