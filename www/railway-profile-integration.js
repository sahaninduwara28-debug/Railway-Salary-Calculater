/* Railway Master Data Phase 1: searchable, offline-only optional profile selectors. */
(function () {
  'use strict';
  const DATA_URL = './data/railway-profile-cascade-v1.2.3.json';
  const $ = id => document.getElementById(id);
  const clean = value => String(value == null ? '' : value).trim();
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let data = null;
  const forms = Object.create(null);
  const getProfile = () => { try { return typeof state !== 'undefined' && state.profile || {}; } catch (_) { return {}; } };
  const getState = prefix => forms[prefix] || (forms[prefix] = {orgId:'',orgName:'',orgType:'',division:'',designationId:'',designationName:'',categoryId:'',categoryName:'',grade:''});

  function installStyles() {
    if ($('railwayMasterProfileStyles')) return;
    const style = document.createElement('style');
    style.id = 'railwayMasterProfileStyles';
    style.textContent = '.railway-profile-box{grid-column:1/-1;margin:12px 0;padding:14px;border:1px solid var(--line);border-radius:16px;background:var(--panel2)}.railway-profile-head{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px}.railway-profile-head strong{font-size:14px}.railway-profile-head small,.railway-profile-note{font-size:10px;color:var(--muted)}.railway-profile-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}@media(min-width:640px){.railway-profile-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}.railway-profile-field{min-width:0}.railway-profile-field label{display:block;margin:0 0 5px;font-size:12px;font-weight:700}.railway-profile-field input{width:100%;min-height:46px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--txt);font:inherit;font-size:13px}.railway-profile-field input:focus{outline:2px solid var(--accent);outline-offset:1px}.railway-profile-note{display:block;line-height:1.5;margin-top:5px}.railway-profile-warning{color:var(--gold)}';
    document.head.appendChild(style);
  }
  function field(prefix,key,label,value,note,listId) {
    const id=prefix+'Railway'+key, list=listId||id+'Options';
    return '<div class="railway-profile-field"><label for="'+id+'">'+esc(label)+'</label><input id="'+id+'" list="'+list+'" autocomplete="off" placeholder="Search or enter '+esc(label.toLowerCase())+'" value="'+esc(value)+'"><small class="railway-profile-note">'+esc(note||'')+'</small><datalist id="'+list+'"></datalist></div>';
  }
  function options(listId,items) {
    const list=$(listId); if (!list) return;
    list.innerHTML=(items||[]).map(item=>'<option value="'+esc(item.name)+'"></option>').join('');
  }
  function mount(prefix) {
    let root=$(prefix+'RailwayProfileFields');
    if(!root){
      const anchor=$(prefix==='g'?'g_emp':'p_employeeId');
      if(!anchor||!anchor.parentElement)return null;
      root=document.createElement('div');
      root.id=prefix+'RailwayProfileFields';
      anchor.parentElement.insertAdjacentElement('afterend',root);
    }
    if(prefix==='p'){
      const legacy=$('p_designation');
      if(legacy&&legacy.parentElement)legacy.parentElement.style.display='none';
    }
    root.className='railway-profile-box';
    root.innerHTML='<div class="railway-profile-head"><strong>Railway Employment Details / දුම්රිය සේවා තොරතුරු</strong><small>Optional · Profile only</small></div><div class="railway-profile-grid">'+
      field(prefix,'Org','Sub Department / Unit / උප දෙපාර්තමේන්තුව','', 'මුලින් උප දෙපාර්තමේන්තුව හෝ ඒකකය තෝරන්න. නම type කර search කළ හැකියි.')+
      '<div id="'+prefix+'RailwayDivisionWrap"></div><div id="'+prefix+'RailwayDesignationWrap"></div><div id="'+prefix+'RailwayCategoryWrap"></div><div id="'+prefix+'RailwayGradeWrap"></div></div><small id="'+prefix+'RailwayStatus" class="railway-profile-note">මෙම තොරතුරු Profile එකට පමණි. Salary / OT / Leave ගණනය කිරීම් වෙනස් නොකරයි.</small>';
    return root;
  }
  function setLegacy(prefix,name){const old=$(prefix+'_designation');if(old)old.value=name||'';}
  function getOrg(value){return data.organisations.find(x=>x.name.toLowerCase()===clean(value).toLowerCase())||null;}
  function getRole(value,orgId){return data.designations.find(x=>x.home===orgId&&x.name.toLowerCase()===clean(value).toLowerCase())||null;}
  function bind(prefix,key,handler){const el=$(prefix+'Railway'+key);if(el)el.addEventListener('change',()=>handler(clean(el.value)));return el;}
  function status(prefix,message,warning){const el=$(prefix+'RailwayStatus');if(el){el.textContent=message||'';el.classList.toggle('railway-profile-warning',!!warning)}}

  function renderCategoryGrade(prefix,role) {
    const s=getState(prefix),cw=$(prefix+'RailwayCategoryWrap'),gw=$(prefix+'RailwayGradeWrap');
    if(!s.designationName){
      cw.innerHTML='<div class="railway-profile-field"><label>Service Category / සේවා කාණ්ඩය</label><input disabled placeholder="Select a designation first"></div>';
      gw.innerHTML='<div class="railway-profile-field"><label>Grade / ශ්‍රේණිය</label><input disabled placeholder="Select a designation first"></div>';
      return;
    }
    const cats=role&&role.categoryId?data.categories.filter(x=>x.id===role.categoryId):data.categories;
    cw.innerHTML=field(prefix,'Category','Service Category / සේවා කාණ්ඩය',s.categoryName,role&&role.categoryId?'මෙම තනතුරට Master Data හි සම්බන්ධ කළ එකම කාණ්ඩය පෙන්වයි.':'තනතුරට නිශ්චිත category mapping එක තහවුරු කර නැත. මෙහි තේරීම profile detail එකක් පමණි.',prefix+'RailwayCategoryOptions');
    options(prefix+'RailwayCategoryOptions',cats);
    bind(prefix,'Category',v=>{const found=cats.find(x=>x.name.toLowerCase()===v.toLowerCase());s.categoryId=found?found.id:(v?'CUSTOM':'');s.categoryName=found?found.name:v});
    const grades=role&&role.grades||[];
    if(grades.length){
      gw.innerHTML=field(prefix,'Grade','Grade / ශ්‍රේණිය',s.grade,'තහවුරු කළ ශ්‍රේණි පමණක් list එකේ ඇත.',prefix+'RailwayGradeOptions');
      options(prefix+'RailwayGradeOptions',grades.map(x=>({name:x})));
      bind(prefix,'Grade',v=>{s.grade=grades.find(x=>x.toLowerCase()===v.toLowerCase())||''});
    }else{
      gw.innerHTML=field(prefix,'Grade','Grade / ශ්‍රේණිය',s.grade,'මෙම තනතුරට Grade mapping තහවුරු කර නැත; ඔබගේ grade එක manually ඇතුළත් කළ හැකියි.');
      bind(prefix,'Grade',v=>s.grade=v);
    }
  }
  function renderDependents(prefix) {
    const s=getState(prefix),org=data.organisations.find(x=>x.id===s.orgId)||null;
    const divWrap=$(prefix+'RailwayDivisionWrap'),roleWrap=$(prefix+'RailwayDesignationWrap');
    if(!org){
      divWrap.innerHTML='';
      if(s.orgName||s.designationName){
        roleWrap.innerHTML=field(prefix,'Designation','Designation / තනතුර',s.designationName,'Sub Department / Unit එකක් තෝරා නැතිනම් මෙහි පැරණි හෝ custom තනතුර manually ඇතුළත් කළ හැකියි.');
        bind(prefix,'Designation',v=>{s.designationId=v?'CUSTOM':'';s.designationName=v;s.categoryId='';s.categoryName='';s.grade='';setLegacy(prefix,v);renderCategoryGrade(prefix,null)});
      }else{
        roleWrap.innerHTML='<div class="railway-profile-field"><label>Designation / තනතුර</label><input disabled placeholder="Select a Sub Department or Unit first"></div>';
      }
      renderCategoryGrade(prefix,null);
      return;
    }
    if(org.divisions&&org.divisions.length){
      divWrap.innerHTML=field(prefix,'Division','Division / ප්‍රාදේශීය අංශය',s.division,'තහවුරු කළ divisions පමණක් suggestions ලෙස පෙන්වයි.',prefix+'RailwayDivisionOptions');
      options(prefix+'RailwayDivisionOptions',org.divisions.map(x=>({name:x})));
      bind(prefix,'Division',v=>{s.division=org.divisions.find(x=>x.toLowerCase()===v.toLowerCase())||v});
    }else{
      divWrap.innerHTML=field(prefix,'Division','Office / Depot / Workshop / අංශය',s.division,'නිල division ලැයිස්තුවක් තහවුරු කර නැත; අවශ්‍යනම් manually ඇතුළත් කරන්න.');
      bind(prefix,'Division',v=>s.division=v);
    }
    const roles=data.designations.filter(x=>x.home===org.id);
    roleWrap.innerHTML=field(prefix,'Designation','Designation / තනතුර',s.designationName,roles.length?'තෝරාගත් උප දෙපාර්තමේන්තුවට / ඒකකයට සම්බන්ධ තනතුරු පමණක් suggestions ලෙස පෙන්වයි.':'මෙම ස්ථානයට designation mapping නොමැත; manually ඇතුළත් කරන්න.',prefix+'RailwayDesignationOptions');
    options(prefix+'RailwayDesignationOptions',roles);
    bind(prefix,'Designation',v=>{
      const role=getRole(v,org.id);
      s.designationId=role?role.id:(v?'CUSTOM':'');
      s.designationName=v;
      s.categoryId=role&&role.categoryId||'';
      s.categoryName=role&&role.category||'';
      s.grade='';
      setLegacy(prefix,v);
      renderCategoryGrade(prefix,role);
    });
    renderCategoryGrade(prefix,getRole(s.designationName,org.id));
  }
  function selectOrg(prefix,value) {
    const s=getState(prefix),org=getOrg(value),id=org?org.id:(value?'CUSTOM':'');
    if(s.orgId!==id||s.orgName!==value){
      s.division='';s.designationId='';s.designationName='';s.categoryId='';s.categoryName='';s.grade='';
      setLegacy(prefix,'');
    }
    s.orgId=id;s.orgName=value;s.orgType=org?org.type:(value?'custom':'');
    renderDependents(prefix);
    if(org&&org.type==='candidate')status(prefix,'Procurement Sub Department එක research source එකේ classification conflict එකක් ලෙස සලකුණු කර ඇත. මෙය confirmed sub-department එකක් ලෙස නොසලකන්න.',true);
    else if(org)status(prefix,'තෝරාගත් Sub Department / Unit එකට සම්බන්ධ තනතුරු පමණක් පහතින් පෙන්වයි.',false);
    else if(value)status(prefix,'මෙය organisation chart එකේ තහවුරු කළ entry එකක් නොවේ. ඔබට manually ඇතුළත් කළ හැකියි.',true);
    else status(prefix,'');
  }
  function hydrate(prefix,p) {
    if(!data||!mount(prefix))return;
    const s=getState(prefix),v=p||{};
    s.orgId=clean(v.railwayOrganisationId);
    s.orgName=clean(v.railwayOrganisationName);
    s.orgType=clean(v.railwayOrganisationType);
    s.division=clean(v.railwayDivision);
    s.designationId=clean(v.railwayDesignationId);
    s.designationName=clean(v.railwayDesignationName||v.designation);
    s.categoryId=clean(v.railwayServiceCategoryId);
    s.categoryName=clean(v.railwayServiceCategoryName);
    s.grade=clean(v.railwayGrade);
    if(s.orgId&&!data.organisations.some(x=>x.id===s.orgId))s.orgId='';
    if(!s.orgId&&s.orgName){const restoredOrg=getOrg(s.orgName);if(restoredOrg){s.orgId=restoredOrg.id;s.orgType=restoredOrg.type;}}
    const orgList=data.organisations.map(x=>({name:x.name+(x.type==='candidate'?' · candidate':x.type==='unit'?' · Unit':'')}));
    const validOrgValues=new Set(orgList.map(x=>x.name));
    const orgField=$(prefix+'RailwayOrg');
    if(orgField){
      const list=$(prefix+'RailwayOrgOptions');
      if(list)list.innerHTML=orgList.map(x=>'<option value="'+esc(x.name)+'"></option>').join('');
      // The displayed candidate suffix is informational; the stored organisation name remains canonical.
      orgField.value=s.orgName;
      const onOrgChange=()=>selectOrg(prefix,orgField.value.replace(/ · candidate$| · Unit$/,''));
      orgField.addEventListener('change',onOrgChange);
      orgField.addEventListener('blur',onOrgChange);
    }
    renderDependents(prefix);
    if(s.orgName&&s.orgId)selectOrg(prefix,s.orgName);
    else if(s.orgName)renderDependents(prefix);
    setLegacy(prefix,s.designationName);
    if(s.orgId&&data.organisations.find(x=>x.id===s.orgId)?.type==='candidate')status(prefix,'Procurement Sub Department එක candidate classification එකක් පමණි.',true);
  }
  function capture(prefix) {
    const s=getState(prefix);
    return {
      designation:s.designationName,
      railwayOrganisationId:s.orgId,
      railwayOrganisationName:s.orgName,
      railwayOrganisationType:s.orgType,
      railwayDivision:s.division,
      railwayDesignationId:s.designationId,
      railwayDesignationName:s.designationName,
      railwayServiceCategoryId:s.categoryId,
      railwayServiceCategoryName:s.categoryName,
      railwayGrade:s.grade
    };
  }
  function initialise() {
    installStyles();
    fetch(DATA_URL,{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('Reference data unavailable: '+r.status);return r.json()})
      .then(d=>{
        if(d.version!=='1.2.3'||!Array.isArray(d.organisations)||!Array.isArray(d.designations)||!Array.isArray(d.categories))throw new Error('Unsupported reference data format');
        data=d;
        ['g','p'].forEach(prefix=>hydrate(prefix,getProfile()));
        window.SalaryProRailwayProfile.ready=true;
      }).catch(error=>{
        console.error('Railway Master Data profile selectors:',error);
        ['g','p'].forEach(prefix=>status(prefix,'Railway Master Data could not be loaded. Existing profile fields remain available.',true));
      });
  }
  window.SalaryProRailwayProfile={ready:false,hydrate,capture,getDesignationsForOrganisation:id=>data?data.designations.filter(x=>x.home===id):[],getData:()=>data};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialise,{once:true});else initialise();
})();