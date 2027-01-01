/* Salary Pro Salary Live Tracker V1.
 * Offline-first. Bank notification text is never persisted or uploaded.
 * Community reports contain only month, bank code, source and timestamp.
 */
(function (global) {
 'use strict';

 const BANKS = [
  {code:'BOC',name:'Bank of Ceylon'},
  {code:'PEOPLES',name:"People's Bank"},
  {code:'SAMPATH',name:'Sampath Bank'},
  {code:'SEYLAN',name:'Seylan Bank'},
  {code:'DFCC',name:'DFCC Bank'},
  {code:'NSB',name:'National Savings Bank'},
  {code:'COMMERCIAL',name:'Commercial Bank'},
  {code:'OTHER',name:'Other / වෙනත්'}
 ];
 const STATUS_LABELS = {
  preparing:{en:'Payroll preparation reported',si:'වැටුප් සකස් කිරීමේ තත්ත්වය වාර්තා කර ඇත'},
  sent_to_bank:{en:'Payment instructions reported as sent to bank',si:'ගෙවීම් උපදෙස් බැංකුවට යවා ඇති බව වාර්තා කර ඇත'},
  bank_processing:{en:'Bank processing reported',si:'බැංකු සැකසීම සිදුවන බව වාර්තා කර ඇත'},
  completed:{en:'Payment process marked complete by administrator',si:'පරිපාලක විසින් ගෙවීම් ක්‍රියාවලිය අවසන් බව සටහන් කර ඇත'},
  delayed:{en:'Delay reported by administrator',si:'ප්‍රමාදයක් ඇති බව පරිපාලක වාර්තා කර ඇත'}
 };
 const STORAGE = {
  consent:'salaryProSalaryLiveCommunityConsentV1',
  reminder:'salaryProSalaryLiveReminders2027',
  localStatus:'salaryProSalaryLiveLocalStatusV1',
  lastMonth:'salaryProSalaryLiveSelectedMonth'
 };
 const $ = id => document.getElementById(id);
 let schedule = null;
 let unsubscribeStats = null;
 let unsubscribeAdmin = null;
 let refreshTimer = null;

 function isSinhala() {
  const lang = String(global.i18next?.language || document.documentElement.lang || localStorage.getItem('salaryProLanguage') || localStorage.getItem('lang') || '').toLowerCase();
  return lang.startsWith('si');
 }
 function tr(en,si) { return isSinhala() ? si : en; }
 function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 }
 function localDateKey(date) {
  return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
 }
 function monthKeyFromDate(date) {
  return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
 }
 function monthKeyFromTimestamp(timestamp) {
  const value=Number(timestamp);
  if(!Number.isFinite(value)||value<=0)return '';
  const date=new Date(value);
  return Number.isNaN(date.getTime())?'':monthKeyFromDate(date);
 }
 function selectedMonth() {
  const field=$('salaryLiveMonth');
  const value=field?.value || localStorage.getItem(STORAGE.lastMonth) || monthKeyFromDate(new Date());
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : monthKeyFromDate(new Date());
 }
 function setStatus(message, error) {
  const node=$('salaryLiveStatusMessage');
  if(!node)return;
  node.textContent=String(message||'');
  node.classList.toggle('text-rose-400',!!error);
  node.classList.toggle('text-green-400',!error && !!message);
 }
 function getNativePlugin() {
  return global.SalaryProBankNotificationAccess || global.Capacitor?.Plugins?.SalaryProBankNotificationAccess || null;
 }
 function getLocalNotificationPlugin() {
  return global.SalaryProLocalNotifications || global.Capacitor?.Plugins?.LocalNotifications || null;
 }
 function salaryDateFor(month) {
  if(!schedule)return null;
  const year=Number(month.slice(0,4));
  const yearSchedule=schedule[year];
  if(!yearSchedule||!Array.isArray(yearSchedule.months))return null;
  const monthNumber=Number(month.slice(5,7));
  return yearSchedule.months.find(item=>item.month===monthNumber)||null;
 }
 function renderSchedule() {
  const month=selectedMonth();
  const item=salaryDateFor(month);
  const target=$('salaryLiveSchedule');
  const adminBox=$('salaryLiveAdminStatus');
  if(target) {
   if(!item) {
    target.innerHTML='<p class="subtle text-sm">'+tr('An official Treasury salary schedule for this year is not loaded in Salary Pro.','මෙම වර්ෂය සඳහා නිල භාණ්ඩාගාර වැටුප් දින දර්ශනය Salary Pro තුළ ඇතුළත් කර නැහැ.')+'</p>';
   } else {
    const salary=new Date(item.salaryDate+'T00:00:00');
    const advance=new Date(item.salaryAdvanceDate+'T00:00:00');
    const fmt=d=>new Intl.DateTimeFormat(isSinhala()?'si-LK':'en-GB',{day:'2-digit',month:'long',year:'numeric',weekday:'long'}).format(d);
    target.innerHTML='<div class="grid sm:grid-cols-2 gap-3">'+
     '<div class="rounded-xl p-3" style="background:var(--panel2);border:1px solid var(--line)"><small class="subtle">'+tr('Published Government Servants salary date','රජයේ සේවක වැටුප් සඳහා ප්‍රකාශිත දිනය')+'</small><b class="block text-lg mt-1">'+escapeHtml(fmt(salary))+'</b></div>'+
     '<div class="rounded-xl p-3" style="background:var(--panel2);border:1px solid var(--line)"><small class="subtle">'+tr('Salary advance date (separate payment)','වැටුප් අත්තිකාරම් දිනය (වෙනම ගෙවීමක්)')+'</small><b class="block text-lg mt-1">'+escapeHtml(fmt(advance))+'</b></div></div>'+
     '<p class="subtle text-xs mt-3">'+tr('Reference only: this is the published Government Servants schedule. It is not a confirmed Railway Accounts processing time or an individual bank-credit guarantee. If a Railway-specific instruction differs, follow that instruction. Do not infer a new date just because a scheduled day is a holiday.','යොමුවක් පමණි: මෙය ප්‍රකාශිත රජයේ සේවක දින දර්ශනයයි. Railway Accounts සැකසීමේ නිශ්චිත වේලාවක් හෝ එක් එක් සේවකයාගේ ගිණුමට මුදල් බැර වන සහතිකයක් නොවේ. Railway විශේෂ උපදෙස් වෙනස් නම් ඒවා අනුගමනය කරන්න. නිවාඩු දිනයක් වූ පමණින් වෙනත් දිනයක් අනුමාන නොකරන්න.')+'</p>';
   }
  }
  if(adminBox) adminBox.textContent=tr('Waiting for an administrator update. The schedule above is not a bank-credit confirmation.','පරිපාලක යාවත්කාලීන කිරීමක් බලාපොරොත්තු වේ. ඉහත දිනය බැංකු ගිණුමට මුදල් බැරවීම තහවුරු කිරීමක් නොවේ.');
 }
 async function loadSchedule() {
  const loaded={};
  const years=[2026,2027];
  for(const year of years) {
   try {
    const response=await fetch('./data/treasury-salary-dates-'+year+'.json',{cache:'no-store'});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const data=await response.json();
    if(data?.schema!=='salary-pro-treasury-salary-calendar/v1'||data?.year!==year||!Array.isArray(data.months)||data.months.length!==12)throw new Error('Invalid schedule format');
    loaded[year]=data;
   } catch(error) {
    console.warn('Salary Live Treasury schedule '+year+' unavailable:',error?.message||error);
   }
  }
  schedule=loaded;
  if(!schedule[2027]) {
   schedule[2027]={year:2027,months:[
    {month:1,salaryDate:'2027-01-25',salaryAdvanceDate:'2027-01-08'},
    {month:2,salaryDate:'2027-02-25',salaryAdvanceDate:'2027-02-10'},
    {month:3,salaryDate:'2027-03-25',salaryAdvanceDate:'2027-03-09'},
    {month:4,salaryDate:'2027-04-09',salaryAdvanceDate:'2027-04-09'},
    {month:5,salaryDate:'2027-05-25',salaryAdvanceDate:'2027-05-10'},
    {month:6,salaryDate:'2027-06-25',salaryAdvanceDate:'2027-06-10'},
    {month:7,salaryDate:'2027-07-23',salaryAdvanceDate:'2027-07-09'},
    {month:8,salaryDate:'2027-08-25',salaryAdvanceDate:'2027-08-10'},
    {month:9,salaryDate:'2027-09-24',salaryAdvanceDate:'2027-09-10'},
    {month:10,salaryDate:'2027-10-25',salaryAdvanceDate:'2027-10-08'},
    {month:11,salaryDate:'2027-11-25',salaryAdvanceDate:'2027-11-10'},
    {month:12,salaryDate:'2027-12-23',salaryAdvanceDate:'2027-12-10'}
   ]};
  }
  renderSchedule();
 }
 function readLocalStatus() {
  try{return JSON.parse(localStorage.getItem(STORAGE.localStatus)||'{}')}catch(_){return {}}
 }
 function saveLocalStatus(status, monthKey=selectedMonth()) {
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey))throw new Error(tr('Choose a valid salary month.','වලංගු වැටුප් මාසයක් තෝරන්න.'));
  const all=readLocalStatus();
  all[monthKey]={status,updatedAt:new Date().toISOString()};
  localStorage.setItem(STORAGE.localStatus,JSON.stringify(all));
  renderLocalStatus();
 }
 function renderLocalStatus() {
  const node=$('salaryLivePersonalStatus');
  if(!node)return;
  const record=readLocalStatus()[selectedMonth()];
  if(!record){node.textContent=tr('You have not marked this month yet.','මෙම මාසය සඳහා ඔබ තවම තත්ත්වයක් සටහන් කර නැහැ.');return;}
  const date=new Date(record.updatedAt);
  const when=Number.isNaN(date.getTime())?'':date.toLocaleString(isSinhala()?'si-LK':'en-GB');
  node.textContent=(record.status==='received'?tr('You marked salary as received on this device.','ඔබ මෙම උපාංගයේ වැටුප ලැබුණු බව සටහන් කළා.'):tr('You marked salary as not received yet on this device.','ඔබ මෙම උපාංගයේ වැටුප තවම ලැබී නැති බව සටහන් කළා.'))+(when?' · '+when:'');
 }
 function renderBankOptions() {
  const select=$('salaryLiveBank');
  if(!select||select.options.length>1)return;
  select.innerHTML='<option value="">'+tr('Select your bank','ඔබගේ බැංකුව තෝරන්න')+'</option>'+BANKS.map(bank=>'<option value="'+bank.code+'">'+escapeHtml(bank.name)+'</option>').join('');
 }
 async function ensureFirebase() {
  if(!global._fbDb && typeof global.loadFirebase==='function') {
   const ok=await global.loadFirebase();
   if(!ok)throw new Error(tr('Cloud service could not be initialized. Offline functions remain available.','Cloud සේවාව සූදානම් කළ නොහැකි වුණා. Offline පහසුකම් දිගටම ක්‍රියා කරයි.'));
  }
  const db=global._fbDb,mod=global._dbMod,auth=global._fbAuth;
  if(!db||!mod||!auth)throw new Error(tr('Sign in to your Salary Pro account to use optional community reporting.','විකල්ප සමූහ වාර්තාකරණය භාවිත කිරීමට Salary Pro ගිණුමට Sign in වන්න.'));
  if(!auth.currentUser && global._authMod?.onAuthStateChanged) {
   await new Promise((resolve,reject)=>{
    let done=false;
    const timer=setTimeout(()=>finish(new Error('Authentication state is not ready.')),12000);
    const finish=(error)=>{if(done)return;done=true;clearTimeout(timer);unsubscribe?.();error?reject(error):resolve();};
    let unsubscribe=null;
    unsubscribe=global._authMod.onAuthStateChanged(auth,user=>{if(user)finish();});
   });
  }
  if(!auth.currentUser)throw new Error(tr('Please sign in first.','පළමුව Sign in වන්න.'));
  return {db,mod,auth,user:auth.currentUser};
 }
 async function enableReminders() {
  const plugin=getLocalNotificationPlugin();
  if(!plugin?.schedule)throw new Error(tr('Local notifications are unavailable in this build.','මෙම build එකේ Local Notifications පහසුකම නැහැ.'));
  const permissions=await plugin.checkPermissions?.();
  if(permissions?.display!=='granted') {
   const requested=await plugin.requestPermissions?.();
   if(requested?.display && requested.display!=='granted')throw new Error(tr('Notification permission was not granted.','Notification අවසරය ලබා දුන්නේ නැහැ.'));
  }
  if(!schedule)await loadSchedule();
  const notifications=[];
  (schedule?.[2027]?.months||[]).forEach(item=>{
   const salary=new Date(item.salaryDate+'T08:30:00');
   const prior=new Date(salary.getTime()-24*60*60*1000);
   const base=96000000+2027*1000+item.month*10;
   if(prior.getTime()>Date.now()+60000)notifications.push({id:base,title:tr('Salary date reminder','වැටුප් දින මතක් කිරීම'),body:tr('The published Government Servants salary date is scheduled for tomorrow. This is a reminder, not a credit confirmation.','ප්‍රකාශිත රජයේ සේවක වැටුප් දිනය හෙටට නියම කර ඇත. මෙය මතක් කිරීමක් පමණි; මුදල් බැරවීම තහවුරු කිරීමක් නොවේ.'),schedule:{at:prior},smallIcon:'ic_stat_salarypro_train'});
   if(salary.getTime()>Date.now()+60000)notifications.push({id:base+1,title:tr('Published salary date','ප්‍රකාශිත වැටුප් දිනය'),body:tr('Today is the published Government Servants salary date. Check your bank app for actual credit.','අද ප්‍රකාශිත රජයේ සේවක වැටුප් දිනයයි. සැබෑ මුදල් බැරවීම බැංකු App එකෙන් පරීක්ෂා කරන්න.'),schedule:{at:salary},smallIcon:'ic_stat_salarypro_train'});
  });
  await plugin.schedule({notifications});
  localStorage.setItem(STORAGE.reminder,'1');
  const label=$('salaryLiveReminderStatus');
  if(label)label.textContent=tr('2027 salary-date reminders are scheduled on this device.','2027 වැටුප් දින මතක් කිරීම් මෙම උපාංගයේ සකස් කර ඇත.');
 }
 async function disableReminders() {
  const plugin=getLocalNotificationPlugin();
  if(plugin?.cancel) {
   const ids=[];
   (schedule?.[2027]?.months||[]).forEach(item=>{const base=96000000+2027*1000+item.month*10;ids.push({id:base},{id:base+1});});
   await plugin.cancel({notifications:ids});
  }
  localStorage.removeItem(STORAGE.reminder);
  const label=$('salaryLiveReminderStatus');
  if(label)label.textContent=tr('Salary reminders are disabled.','වැටුප් මතක් කිරීම් අක්‍රිය කර ඇත.');
 }
 async function updateNotificationAccess() {
  const plugin=getNativePlugin();
  const status=$('salaryLiveDetectionStatus');
  const button=$('salaryLiveEnableDetection');
  if(!plugin?.hasAccess) {
   if(status)status.textContent=tr('Bank notification detection is available only in the Android APK. Manual confirmation works on every platform.','බැංකු Notification හඳුනාගැනීම Android APK එකේ පමණයි. Manual තහවුරු කිරීම සියලු platform වල ක්‍රියා කරයි.');
   if(button)button.textContent=tr('Android-only feature','Android සඳහා පමණයි');
   return;
  }
  try {
   const result=await plugin.hasAccess();
   const enabled=await plugin.getMonitoringEnabled?.();
   if(status)status.textContent=result?.granted && enabled?.enabled
    ? tr('Bank notification access is enabled. Only supported bank apps are monitored, and raw notification text is not stored.','බැංකු Notification අවසරය සක්‍රියයි. සහාය දක්වන බැංකු Apps පමණක් නිරීක්ෂණය කරයි. මුල් Notification පෙළ සුරකින්නේ නැහැ.')
    : tr('Bank detection is off or OS access has not been granted. Enable it only after reading the privacy note.','බැංකු හඳුනාගැනීම අක්‍රියයි හෝ OS අවසරය ලබා දී නැහැ. Privacy සටහන කියවීමෙන් පසු පමණක් සක්‍රිය කරන්න.');
   if(button)button.textContent=result?.granted
    ? (enabled?.enabled?tr('Disable bank detection','බැංකු හඳුනාගැනීම අක්‍රිය කරන්න'):tr('Enable bank detection','බැංකු හඳුනාගැනීම සක්‍රිය කරන්න'))
    : tr('Grant Android notification access','Android Notification අවසරය ලබාදෙන්න');
  } catch(error) {
   if(status)status.textContent=tr('Could not read notification access status.','Notification අවසර තත්ත්වය කියවිය නොහැකි වුණා.');
  }
 }
 function renderCandidates(candidates) {
  const host=$('salaryLiveCandidates');
  if(!host)return;
  const list=(Array.isArray(candidates)?candidates:[]).filter(item=>
   item&&typeof item.id==='string'&&item.id.length>0&&
   BANKS.some(bank=>bank.code===item.bankCode)&&
   !!monthKeyFromTimestamp(item.postedAt)
  );
  if(!list.length){host.innerHTML='<p class="subtle text-xs">'+tr('No supported-bank credit notification candidates are waiting.','සහාය දක්වන බැංකු වලින් තවම credit notification යෝජනා ලැබී නැහැ.')+'</p>';return;}
  host.innerHTML=list.map(item=>{
   const bank=BANKS.find(value=>value.code===item.bankCode)?.name||item.bankCode;
   const at=new Date(Number(item.postedAt));
   const monthKey=monthKeyFromTimestamp(item.postedAt);
   const monthLabel=new Intl.DateTimeFormat(isSinhala()?'si-LK':'en-GB',{month:'long',year:'numeric'}).format(at);
   const time=at.toLocaleString(isSinhala()?'si-LK':'en-GB');
   return '<div class="rounded-xl p-3 mb-2" style="background:var(--panel2);border:1px solid var(--line)"><b>'+escapeHtml(bank)+'</b><p class="subtle text-xs mt-1">'+escapeHtml(time)+' · '+tr('Salary month: ','වැටුප් මාසය: ')+escapeHtml(monthLabel)+' · '+(item.salaryHint?tr('Salary-related wording detected; still needs your confirmation.','වැටුප් සම්බන්ධ වචන හඳුනාගෙන ඇත; ඔබගේ තහවුරු කිරීම තවම අවශ්‍යයි.'):tr('Possible credit notification; it may be unrelated to salary.','මුදල් බැරවීමේ Notification එකක් විය හැකියි; එය වැටුපට අදාළ නොවිය හැකියි.'))+'</p><button class="btn primary mt-2" type="button" data-salary-live-candidate="'+escapeHtml(item.id)+'">'+tr('Confirm salary for ','වැටුප ලැබුණේ ')+escapeHtml(monthKey)+' · '+tr('Confirm','තහවුරු කරන්න')+'</button></div>';
  }).join('');
  host.querySelectorAll('[data-salary-live-candidate]').forEach(button=>button.addEventListener('click',async()=>{
   const candidate=list.find(item=>item.id===button.getAttribute('data-salary-live-candidate'));
   if(!candidate)return;
   const candidateMonth=monthKeyFromTimestamp(candidate.postedAt);
   if(!candidateMonth){setStatus(tr('The notification date is unavailable. Please mark the salary month manually.','Notification දිනය ලබාගත නොහැකියි. කරුණාකර වැටුප් මාසය තෝරා අතින් සටහන් කරන්න.'),true);return;}
   const monthField=$('salaryLiveMonth');
   if(monthField)monthField.value=candidateMonth;
   localStorage.setItem(STORAGE.lastMonth,candidateMonth);
   renderSchedule();
   renderLocalStatus();
   const bank=$('salaryLiveBank');
   if(bank)bank.value=candidate.bankCode;
   saveLocalStatus('received',candidateMonth);
   const nativePlugin=getNativePlugin();
   try{await nativePlugin?.clearCandidate?.({id:candidate.id});}catch(error){console.warn('Could not clear confirmed local bank candidate:',error);}
   let communityResult=null;
   let communityError=null;
   if(localStorage.getItem(STORAGE.consent)==='1'){
    try{communityResult=await reportCommunity('bank_notification',candidate.bankCode,candidateMonth);}
    catch(error){communityError=error;}
   }
   await getCandidates();
   if(communityError)setStatus(tr('Salary for ','වැටුප සඳහා ')+candidateMonth+tr(' was saved on this device, but community sharing failed: ',' සඳහා වැටුප මෙම උපාංගයේ සුරැකි නමුත් community sharing අසාර්ථකයි: ')+(communityError?.message||''),true);
   else if(communityResult?.alreadyExists)setStatus(tr('Salary for '+candidateMonth+' was saved locally. A community confirmation for this month was already shared.',''+candidateMonth+' සඳහා වැටුප උපාංගයේ සුරැකුවා. මෙම මාසයට Community තහවුරු කිරීමක් දැනටමත් බෙදාගෙන ඇත.'));
   else if(communityResult?.shared)setStatus(tr('You confirmed salary for '+candidateMonth+' and shared the voluntary bank/month count.','ඔබ '+candidateMonth+' සඳහා වැටුප ලැබුණු බව තහවුරු කර ස්වේච්ඡා බැංකු/මාස ගණන බෙදාගත්තා.'));
   else setStatus(tr('You confirmed salary for '+candidateMonth+' on this device only.','ඔබ '+candidateMonth+' සඳහා වැටුප ලැබුණු බව මෙම උපාංගයේ පමණක් තහවුරු කළා.'));
  }));
 }
 async function getCandidates() {
  const plugin=getNativePlugin();
  if(!plugin?.getCandidates){renderCandidates([]);return;}
  try{const result=await plugin.getCandidates();renderCandidates(result?.candidates||[]);}catch(error){console.warn('Bank notification candidate read failed:',error);}
 }
 async function confirmBankDetection() {
  const plugin=getNativePlugin();
  if(!plugin)throw new Error(tr('Install the Android APK to use bank notification detection.','බැංකු Notification හඳුනාගැනීම සඳහා Android APK එක install කරන්න.'));
  const access=await plugin.hasAccess();
  if(!access?.granted) {
   await plugin.setMonitoringEnabled({enabled:true});
   await plugin.openSettings();
   setStatus(tr('Enable Salary Pro in Android Notification access, then return here.','Android Notification access තුළ Salary Pro සක්‍රිය කර නැවත මෙතැනට එන්න.'));
   return;
  }
  const enabled=await plugin.getMonitoringEnabled?.();
  await plugin.setMonitoringEnabled({enabled:!enabled?.enabled});
  await updateNotificationAccess();
  await getCandidates();
 }
 async function reportCommunity(source, forcedBank, forcedMonth) {
  if(localStorage.getItem(STORAGE.consent)!=='1')throw new Error(tr('Turn on the separate community-sharing consent first.','වෙනම Community Sharing අවසරය පළමුව සක්‍රිය කරන්න.'));
  const bankCode=forcedBank || $('salaryLiveBank')?.value || '';
  if(!BANKS.some(item=>item.code===bankCode))throw new Error(tr('Select the bank that received your salary.','ඔබගේ වැටුප ලැබුණු බැංකුව තෝරන්න.'));
  const monthKey=forcedMonth||selectedMonth();
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey))throw new Error(tr('Choose a valid salary month.','වලංගු වැටුප් මාසයක් තෝරන්න.'));
  const {db,mod,user}=await ensureFirebase();
  const reportRef=mod.doc(db,'salaryLiveReports',monthKey,'members',user.uid);
  const statId=monthKey+'_'+bankCode;
  const statRef=mod.doc(db,'salaryLiveStats',statId);
  let alreadyExists=false;
  await mod.runTransaction(db,async transaction=>{
   const oldReport=await transaction.get(reportRef);
   if(oldReport.exists()){alreadyExists=true;return;}
   const oldStats=await transaction.get(statRef);
   const count=oldStats.exists()?Number(oldStats.data().receivedCount||0):0;
   transaction.set(reportRef,{
    uid:user.uid,monthKey,bankCode,status:'received',source:source==='bank_notification'?'bank_notification':'manual',
    reportedAt:mod.serverTimestamp(),schemaVersion:1
   });
   transaction.set(statRef,{
    monthKey,bankCode,receivedCount:count+1,updatedAt:mod.serverTimestamp(),schemaVersion:1
   });
  });
  if(alreadyExists) {
   await refreshCommunityStats();
   return {shared:false,alreadyExists:true,monthKey,bankCode};
  }
  await refreshCommunityStats();
  return {shared:true,alreadyExists:false,monthKey,bankCode};
 }
 async function refreshCommunityStats() {
  const host=$('salaryLiveCommunityStats');
  if(!host)return;
  try {
   const {db,mod}=await ensureFirebase();
   const monthKey=selectedMonth();
   if(unsubscribeStats){unsubscribeStats();unsubscribeStats=null;}
   const q=mod.query(mod.collection(db,'salaryLiveStats'),mod.where('monthKey','==',monthKey));
   unsubscribeStats=mod.onSnapshot(q,snapshot=>{
    const counts=new Map();
    snapshot.forEach(docSnap=>{
     const data=docSnap.data();
     if(BANKS.some(bank=>bank.code===data.bankCode))counts.set(data.bankCode,Number(data.receivedCount||0));
    });
    const rows=BANKS.filter(bank=>bank.code!=='OTHER').map(bank=>({bank,count:counts.get(bank.code)||0})).filter(row=>row.count>0).sort((a,b)=>b.count-a.count);
    host.innerHTML=rows.length?rows.map(row=>'<div class="flex justify-between gap-3 border-b py-2" style="border-color:var(--line)"><span>'+escapeHtml(row.bank.name)+'</span><b class="tabular-nums">'+row.count+'</b></div>').join(''):'<p class="subtle text-xs">'+tr('No community confirmations have been shared for this month yet.','මෙම මාසයට තවම Community තහවුරු කිරීම් ලැබී නැහැ.')+'</p>';
    const total=rows.reduce((sum,row)=>sum+row.count,0);
    const summary=$('salaryLiveCommunitySummary');
    if(summary)summary.textContent=tr('Voluntary confirmations shared: ','ස්වේච්ඡාවෙන් බෙදාගත් තහවුරු කිරීම්: ')+total+' · '+tr('not an official payroll count or a complete employee total.','මෙය නිල වැටුප් ගණනක් හෝ සියලු සේවකයන්ගේ සම්පූර්ණ ගණනක් නොවේ.');
   },error=>{
    console.warn('Salary Live stats listener failed:',error);
    host.textContent=error?.code==='permission-denied' ? tr('Firebase denied access. The Salary Live Firestore rules must be deployed for this app version.','Firebase ප්‍රවේශය ප්‍රතික්ෂේප කළා. මෙම App version එක සඳහා Salary Live Firestore rules deploy කළ යුතුයි.') : tr('Community counts could not be loaded. Check internet, Firebase sign-in and cloud access.','Community ගණන් ලබාගත නොහැකි වුණා. Internet, Firebase sign-in සහ Cloud access පරීක්ෂා කරන්න.');
   });
  } catch(error) {
   host.textContent=tr('Sign in to view optional community aggregates.','විකල්ප Community සමූහ ගණන් බැලීමට Sign in වන්න.');
  }
 }
 async function watchAdminStatus() {
  const node=$('salaryLiveAdminStatus');
  if(!node)return;
  try{
   const {db,mod}=await ensureFirebase();
   const monthKey=selectedMonth();
   if(unsubscribeAdmin){unsubscribeAdmin();unsubscribeAdmin=null;}
   unsubscribeAdmin=mod.onSnapshot(mod.doc(db,'salaryLiveAdminStatus',monthKey),snapshot=>{
    if(!snapshot.exists()){node.textContent=tr('No administrator update has been published for this month.','මෙම මාසයට පරිපාලක යාවත්කාලීනයක් තවම නිකුත් කර නැහැ.');return;}
    const data=snapshot.data();
    const item=STATUS_LABELS[data.status];
    if(!item){node.textContent=tr('An administrator update is available, but its status is not recognised.','පරිපාලක යාවත්කාලීනයක් ඇත; තත්ත්වය හඳුනාගත නොහැක.');return;}
    node.textContent=(isSinhala()?item.si:item.en)+(data.note?' · '+data.note:'')+' · '+(data.updatedAt?.toDate?.().toLocaleString(isSinhala()?'si-LK':'en-GB')||'');
   },error=>{node.textContent=error?.code==='permission-denied' ? tr('Firebase denied access. The Salary Live Firestore rules must be deployed.','Firebase ප්‍රවේශය ප්‍රතික්ෂේප කළා. Salary Live Firestore rules deploy කළ යුතුයි.') : tr('Administrator updates could not be loaded. Check internet and Firebase access.','පරිපාලක යාවත්කාලීන ලබාගත නොහැකි වුණා. Internet සහ Firebase access පරීක්ෂා කරන්න.');});
  }catch(_){node.textContent=tr('Sign in to load optional administrator updates.','විකල්ප පරිපාලක යාවත්කාලීන ලබාගැනීමට Sign in වන්න.');}
 }
 async function onMonthChanged() {
  const value=selectedMonth();
  localStorage.setItem(STORAGE.lastMonth,value);
  renderSchedule();renderLocalStatus();
  if(unsubscribeStats){unsubscribeStats();unsubscribeStats=null;}
  if(unsubscribeAdmin){unsubscribeAdmin();unsubscribeAdmin=null;}
  await Promise.allSettled([refreshCommunityStats(),watchAdminStatus()]);
 }
 async function init() {
  const section=$('salaryLive');
  if(!section || section.dataset.initialized==='1')return;
  section.dataset.initialized='1';
  const month=$('salaryLiveMonth');
  if(month){month.value=localStorage.getItem(STORAGE.lastMonth)||monthKeyFromDate(new Date());month.addEventListener('change',onMonthChanged);}
  renderBankOptions();
  await loadSchedule();
  renderLocalStatus();
  const consent=$('salaryLiveCommunityConsent');
  if(consent){
   consent.checked=localStorage.getItem(STORAGE.consent)==='1';
   consent.addEventListener('change',()=>{
    if(consent.checked) {
     if(!confirm(tr('Share only this month, bank code and a received confirmation? No name, account number, amount or bank notification text will be shared.','මෙම මාසය, බැංකු කේතය සහ වැටුප ලැබුණු බවට තහවුරු කිරීම පමණක් බෙදාගන්නද? නම, ගිණුම් අංකය, මුදල හෝ බැංකු Notification පෙළ බෙදාගන්නේ නැහැ.')))consent.checked=false;
    }
    localStorage.setItem(STORAGE.consent,consent.checked?'1':'0');
    if(!consent.checked)setStatus(tr('Community sharing is off. Your local salary status still works; previously shared aggregate counts remain.','Community sharing අක්‍රියයි. උපාංගයේ වැටුප් තත්ත්වය දිගටම ක්‍රියා කරයි; පෙර බෙදාගත් සමූහ ගණන් පවතිනු ඇත.'));
    else setStatus(tr('Community sharing is enabled for future salary confirmations only.','ඉදිරි වැටුප් තහවුරු කිරීම් සඳහා පමණක් Community sharing සක්‍රිය කළා.'));
   });
  }
  $('salaryLiveConfirm')?.addEventListener('click',async()=>{
   const shareCommunity=!!consent?.checked&&localStorage.getItem(STORAGE.consent)==='1';
   const bank=$('salaryLiveBank')?.value||'';
   if(shareCommunity&&!bank){setStatus(tr('Select your bank to share the optional community count. Your local confirmation does not require a bank selection.','විකල්ප Community ගණන බෙදාගැනීමට බැංකුව තෝරන්න. උපාංගයේ පමණක් තහවුරු කිරීමට බැංකුවක් තෝරාගැනීම අවශ්‍ය නැහැ.'),true);return;}
   saveLocalStatus('received');
   if(shareCommunity) {
    try{
     const result=await reportCommunity('manual',bank);
     setStatus(result?.alreadyExists
      ?tr('Your salary status is saved locally. A community confirmation for this month was already shared.','ඔබගේ වැටුප් තත්ත්වය උපාංගයේ සුරැකුවා. මෙම මාසයට Community තහවුරු කිරීමක් දැනටමත් බෙදාගෙන ඇත.')
      :tr('Your confirmation was saved on this device and shared as a voluntary bank/month count.','ඔබගේ තහවුරු කිරීම උපාංගයේ සුරැකි අතර ස්වේච්ඡා බැංකු/මාස ගණනක් ලෙස බෙදාගත්තා.'));
    }catch(error){
     setStatus(tr('Your salary status is saved on this device, but community sharing failed: ','ඔබගේ වැටුප් තත්ත්වය උපාංගයේ සුරැකුණා. නමුත් Community බෙදාගැනීම අසාර්ථකයි: ')+(error?.message||''),true);
    }
   } else setStatus(tr('Your salary status was saved on this device only.','ඔබගේ වැටුප් තත්ත්වය මෙම උපාංගයේ පමණක් සුරැකුවා.'));
  });
  $('salaryLiveNotYet')?.addEventListener('click',()=>{saveLocalStatus('not_received');setStatus(tr('Marked as not received on this device only.','තවම ලැබී නැති බව මෙම උපාංගයේ පමණක් සටහන් කළා.'));});
  $('salaryLiveEnableReminders')?.addEventListener('click',async()=>{try{await enableReminders();setStatus(tr('Local reminders enabled.','Local මතක් කිරීම් සක්‍රියයි.'));}catch(error){setStatus(error?.message||'Could not enable reminders.',true);}});
  $('salaryLiveDisableReminders')?.addEventListener('click',async()=>{try{await disableReminders();setStatus(tr('Local reminders disabled.','Local මතක් කිරීම් අක්‍රියයි.'));}catch(error){setStatus(error?.message||'Could not disable reminders.',true);}});
  $('salaryLiveEnableDetection')?.addEventListener('click',async()=>{try{await confirmBankDetection();}catch(error){setStatus(error?.message||'Bank detection could not be changed.',true);}});
  $('salaryLiveRefreshCandidates')?.addEventListener('click',getCandidates);
  await updateNotificationAccess();
  await getCandidates();
  if(localStorage.getItem(STORAGE.reminder)==='1') {
   const label=$('salaryLiveReminderStatus');if(label)label.textContent=tr('2027 salary-date reminders are enabled on this device.','2027 වැටුප් දින මතක් කිරීම් මෙම උපාංගයේ සක්‍රියයි.');
  }
  await onMonthChanged();
 }
 function pageVisible() { return !$('salaryLive')?.classList.contains('hidden'); }
 function start() {
  if(!document.getElementById('salaryLive'))return;
  init().catch(error=>console.warn('Salary Live Tracker did not initialize:',error));
  if(refreshTimer===null)refreshTimer=setInterval(()=>{
   if(pageVisible()){updateNotificationAccess();getCandidates();}
  },15000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&pageVisible()){updateNotificationAccess();getCandidates();}});
 }
 global.SalaryProSalaryLiveTracker=Object.freeze({init,start,refresh:()=>onMonthChanged(),getSupportedBanks:()=>BANKS.map(item=>({code:item.code,name:item.name}))});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})(window);
