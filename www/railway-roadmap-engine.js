/* Offline-first planning calculations. No payroll/attendance writes. */
(function (global) {
 'use strict';
 const validDate=value=>{
  const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value||''));if(!match)return false;
  const d=new Date(Number(match[1]),Number(match[2])-1,Number(match[3]));
  return d.getFullYear()===Number(match[1])&&d.getMonth()===Number(match[2])-1&&d.getDate()===Number(match[3]);
 };
 const validMonth=value=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(value||''));
 function monthIndex(value){if(!validMonth(value))throw new Error('Enter a valid month in YYYY-MM format.');const p=value.split('-').map(Number);return p[0]*12+p[1]-1;}
 function countMonthsInclusive(from,to){const a=monthIndex(from),b=monthIndex(to);if(b<a)throw new Error('The last arrears month cannot be before the effective month.');return b-a+1;}
 function leaveUsage(entries,year,beforeDate){
  const rows=(Array.isArray(entries)?entries:[]).filter(row=>row&&validDate(row.date)&&row.date.slice(0,4)===String(year)&&row.date<beforeDate);
  return {casual:rows.reduce((sum,row)=>sum+(row.type==='cas'?1:row.type==='half'?0.5:0),0),medical:rows.reduce((sum,row)=>sum+(row.type==='med'?1:0),0)};
 }
 function previewLeave(input,entries,settings){
  const v=input||{},cfg=settings||{},start=String(v.startDate||''),end=String(v.endDate||'');
  if(!validDate(start)||!validDate(end)||end<start)throw new Error('Choose a valid leave date range.');
  const days=Number(v.chargeableDays);if(!Number.isFinite(days)||days<=0||days>366||Math.round(days*2)!==days*2)throw new Error('Chargeable leave days must be greater than zero and use whole or half-day values.');
  const type=String(v.leaveType||'');if(!['casual','medical','vacation','lieu','short'].includes(type))throw new Error('Choose a supported leave category.');
  const year=Number(start.slice(0,4)),usage=leaveUsage(entries,year,start),casualQuota=Math.max(0,Number(cfg.annualCasualQuota||cfg.casQ||21)),medicalQuota=Math.max(0,Number(cfg.annualMedicalQuota||cfg.medQ||24));
  let quota=null,used=null,remaining=null;
  if(type==='casual'){quota=casualQuota;used=usage.casual;remaining=Math.max(0,quota-used);}
  else if(type==='medical'){quota=medicalQuota;used=usage.medical;remaining=Math.max(0,quota-used);}
  else if(type==='vacation'||type==='lieu'){
   const manual=Number(v.manualBalance);if(v.manualBalance!==''&&v.manualBalance!=null&&Number.isFinite(manual)&&manual>=0){used=0;remaining=manual;}
  }
  const after=remaining==null?null:remaining-days;
  return {leaveType:type,startDate:start,endDate:end,chargeableDays:days,year,casualQuota,medicalQuota,casualUsedBefore:usage.casual,medicalUsedBefore:usage.medical,quota,used,remainingBefore:remaining,remainingAfter:after,exceedsKnownBalance:after!=null&&after<0,estimateOnly:true,note:type==='casual'||type==='medical'?'Projection uses this device’s saved attendance entries before the selected start date and the current Settings quota. Check the approved Railway leave rule and duty roster.':'No universal Railway quota is assumed for this category. A remaining balance is shown only when you enter it manually. Check your service conditions and roster.'};
 }
 function estimateArrears(input){
  const v=input||{},oldBasic=Number(v.oldBasic),newBasic=Number(v.newBasic);
  if(!Number.isFinite(oldBasic)||oldBasic<0||!Number.isFinite(newBasic)||newBasic<0)throw new Error('Enter valid old and revised monthly basic salary amounts.');
  if(newBasic<oldBasic)throw new Error('The revised basic is lower than the old basic. This planner estimates upward arrears scenarios only; review reductions separately.');
  const months=countMonthsInclusive(v.effectiveMonth,v.arrearsThroughMonth),alreadyPaid=Number(v.alreadyPaid||0);
  if(!Number.isFinite(alreadyPaid)||alreadyPaid<0)throw new Error('Already-paid arrears must be zero or more.');
  const monthlyDifference=newBasic-oldBasic,gross=monthlyDifference*months;
  return {oldBasic,newBasic,monthlyDifference,fromMonth:v.effectiveMonth,toMonth:v.arrearsThroughMonth,months,grossDifference:gross,alreadyPaid,estimatedOutstanding:gross-alreadyPaid,creditIfOverpaid:Math.max(0,alreadyPaid-gross),isOverpaid:alreadyPaid>gross,estimateOnly:true,note:'Full-month simple difference only. This does not model phased Schedule III payments, partial months, step changes, deductions, COLA, overtime, promotions or individual Railway approvals.'};
 }
 function validateCareerEvent(input){
  const v=input||{};if(!validDate(v.date))throw new Error('Enter a valid career event date.');
  if(!String(v.title||'').trim())throw new Error('Enter the event title or post/grade.');
  if(!['appointment','training','efficiency_bar','promotion','transfer','exam','other'].includes(v.type))throw new Error('Choose a valid career event type.');
  if(v.reminderDate&&!validDate(v.reminderDate))throw new Error('Reminder date is not valid.');
  return true;
 }
 global.SalaryProRoadmapEngine=Object.freeze({validDate,validMonth,countMonthsInclusive,leaveUsage,previewLeave,estimateArrears,validateCareerEvent});
})(window);
