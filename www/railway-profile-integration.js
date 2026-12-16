/* Railway Master Data: styled profile dropdowns, searchable roles and source-labelled grades. */
(function () {
  'use strict';
  const DATA_URL = './data/railway-profile-cascade-v1.2.3.json';
  const $ = id => document.getElementById(id);
  const clean = value => String(value == null ? '' : value).trim();
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const MANUAL_GRADES = ['Grade V','Grade IV','Grade III','Grade II','Grade I','Training Period','Training Grade','Special Grade','Supra Grade'];
  let data = null;
  const forms = Object.create(null);
  const getProfile = () => { try { return typeof state !== 'undefined' && state.profile || {}; } catch (_) { return {}; } };
  const getState = prefix => forms[prefix] || (forms[prefix] = {
    orgId:'',orgName:'',orgType:'',orgQuery:'',division:'',divisionDetail:'',
    designationId:'',designationName:'',designationQuery:'',
    categoryId:'',categoryName:'',categoryManual:false,grade:'',gradeManual:false
  });

  function installStyles() {
    if ($('railwayMasterProfileStyles')) return;
    const style = document.createElement('style');
    style.id = 'railwayMasterProfileStyles';
    style.textContent = [
      '.railway-profile-box{grid-column:1/-1;margin:12px 0;padding:15px;border:1px solid var(--line);border-radius:18px;background:var(--panel2);box-shadow:0 8px 24px rgba(0,0,0,.06)}',
      '.railway-profile-head{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:14px}.railway-profile-head strong{font-size:14px}.railway-profile-head small,.railway-profile-note{font-size:10px;color:var(--muted)}',
      '.railway-profile-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}@media(min-width:640px){.railway-profile-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}',
      '.railway-profile-field{min-width:0}.railway-profile-field label{display:block;margin:0 0 6px;font-size:12px;font-weight:750;color:var(--txt)}',
      '.railway-profile-field input,.railway-profile-field select{box-sizing:border-box;width:100%;min-width:0;min-height:49px;padding:11px 42px 11px 13px;border:1px solid var(--line);border-radius:13px;background-color:var(--panel);color:var(--txt);font:inherit;font-size:13px;line-height:1.35;appearance:none;-webkit-appearance:none}',
      '.railway-profile-field select{background-image:linear-gradient(45deg,transparent 50%,var(--muted) 50%),linear-gradient(135deg,var(--muted) 50%,transparent 50%);background-position:calc(100% - 18px) 21px,calc(100% - 13px) 21px;background-size:5px 5px,5px 5px;background-repeat:no-repeat}',
      '.railway-profile-field input:focus,.railway-profile-field select:focus{outline:2px solid var(--accent);outline-offset:1px;border-color:var(--accent)}',
      '.railway-profile-field select:disabled,.railway-profile-field input:disabled{opacity:.6}',
      '.railway-profile-note{display:block;line-height:1.5;margin-top:5px}.railway-profile-warning{color:var(--gold)}',
      '.railway-profile-search{margin-bottom:6px}.railway-profile-selected{display:block;margin-top:6px;padding:8px 10px;border-radius:10px;background:var(--panel);border:1px solid var(--line);font-size:11px;line-height:1.45;white-space:normal;overflow-wrap:anywhere;color:var(--txt)}',
      '.railway-profile-tag{display:inline-block;margin-left:5px;padding:2px 6px;border-radius:6px;background:var(--panel);color:var(--muted);font-size:9px;font-weight:700}',
      '.railway-profile-status{display:flex;align-items:flex-start;gap:7px;padding:9px 10px;margin-top:10px;border:1px solid var(--line);border-radius:11px;background:var(--panel);font-size:10px;line-height:1.5;color:var(--muted)}'
    ].join('');
    document.head.appendChild(style);
  }
  function field(prefix,key,label,value,note,type) {
    const id=prefix+'Railway'+key;
    return '<div class="railway-profile-field"><label for="'+id+'">'+esc(label)+'</label><input id="'+id+'" class="'+(type==='search'?'railway-profile-search':'')+'" type="'+(type||'text')+'" autocomplete="off" placeholder="'+esc(note||'')+'" value="'+esc(value)+'"></div>';
  }
  function selectField(prefix,key,label,value,items,note,placeholder) {
    const id=prefix+'Railway'+key;
    const options=(items||[]).map(item=>'<option value="'+esc(item.value)+'" '+(item.value===value?'selected':'')+(item.disabled?' disabled':'')+'>'+esc(item.label)+'</option>').join('');
    return '<div class="railway-profile-field"><label for="'+id+'">'+esc(label)+'</label><select id="'+id+'"><option value="">'+esc(placeholder||'Select')+'</option>'+options+'</select><small class="railway-profile-note">'+esc(note||'')+'</small></div>';
  }
  function setOptions(id,items,selected,placeholder) {
    const select=$(id); if(!select)return;
    const first='<option value="">'+esc(placeholder||'Select')+'</option>';
    select.innerHTML=first+(items||[]).map(item=>'<option value="'+esc(item.value)+'" '+(item.value===selected?'selected':'')+'>'+esc(item.label)+'</option>').join('');
    select.value=selected||'';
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
    root.innerHTML='<div class="railway-profile-head"><strong>Railway Employment Details / දුම්රිය සේවා තොරතුරු</strong><small>Optional · Profile only</small></div>'+
      '<div class="railway-profile-grid">'+
      '<div id="'+prefix+'RailwayOrgWrap"></div>'+
      '<div id="'+prefix+'RailwayDivisionWrap"></div>'+
      '<div id="'+prefix+'RailwayDesignationWrap"></div>'+
      '<div id="'+prefix+'RailwayCategoryWrap"></div>'+
      '<div id="'+prefix+'RailwayGradeWrap"></div>'+
      '</div><div id="'+prefix+'RailwayStatus" class="railway-profile-status">ⓘ මෙම තොරතුරු Profile එකට පමණි. Salary / OT / Leave ගණනය කිරීම් වෙනස් නොකරයි.</div>';
    renderOrg(prefix);
    return root;
  }
  function setLegacy(prefix,name){const old=$(prefix+'_designation');if(old)old.value=name||'';}
  function getOrgById(id){return data.organisations.find(x=>x.id===id)||null;}
  function getOrgByName(value){return data.organisations.find(x=>x.name.toLowerCase()===clean(value).toLowerCase())||null;}
  function getRoleById(id){return data.designations.find(x=>x.id===id)||null;}
  function getRoleByName(value,orgId){
    const q=clean(value).toLowerCase();
    return data.designations.find(x=>x.name.toLowerCase()===q&&(x.home===orgId||x.home==='ORG-UNASSIGNED'))||null;
  }
  function status(prefix,message,warning){
    const el=$(prefix+'RailwayStatus');
    if(el){el.textContent=(warning?'⚠ ':'ⓘ ')+(message||'');el.classList.toggle('railway-profile-warning',!!warning);}
  }
  function organisationItems(){
    const verifiedDepartments=data.organisations.filter(x=>x.type==='subDepartment');
    const units=data.organisations.filter(x=>x.type==='unit');
    const candidate=data.organisations.filter(x=>x.type==='candidate');
    const unmapped=data.organisations.filter(x=>x.type==='unmapped');
    const list=[];
    verifiedDepartments.forEach(x=>list.push({value:x.id,label:x.name}));
    units.forEach(x=>list.push({value:x.id,label:x.name+' · Unit'}));
    candidate.forEach(x=>list.push({value:x.id,label:x.name+' · candidate / තහවුරු කර නැත'}));
    unmapped.forEach(x=>list.push({value:x.id,label:x.name+' · වෙනම සමූහය'}));
    return list;
  }
  function filterOrganisationItems(items,query,selectedId){
    const needle=clean(query).toLocaleLowerCase();
    if(!needle)return items.slice();
    const filtered=items.filter(item=>{
      const org=getOrgById(item.value);
      const searchText=[item.label,org&&org.name,org&&org.si].filter(Boolean).join(' ').toLocaleLowerCase();
      return searchText.includes(needle);
    });
    if(selectedId&&!filtered.some(item=>item.value===selectedId)){
      const selected=items.find(item=>item.value===selectedId);
      if(selected)filtered.unshift({...selected,label:selected.label+' · selected'});
    }
    return filtered;
  }
  function renderOrg(prefix){
    const s=getState(prefix),wrap=$(prefix+'RailwayOrgWrap');
    if(!wrap)return;
    const allItems=organisationItems();
    wrap.innerHTML=field(prefix,'OrgSearch','Search Sub Department / Unit / උප දෙපාර්තමේන්තුව',s.orgQuery,'Type in English or Sinhala to search','search')+
      selectField(prefix,'Org','Sub Department / Unit / උප දෙපාර්තමේන්තුව',s.orgId,filterOrganisationItems(allItems,s.orgQuery,s.orgId),'නිල ව්‍යුහයේ තහවුරු කළ උප දෙපාර්තමේන්තු සහ Units මෙහි ඇත.','Sub Department / Unit තෝරන්න');
    const search=$(prefix+'RailwayOrgSearch');
    if(search)search.addEventListener('input',()=>{
      s.orgQuery=search.value;
      setOptions(prefix+'RailwayOrg',filterOrganisationItems(allItems,s.orgQuery,s.orgId),s.orgId,'Sub Department / Unit තෝරන්න');
    });
    const el=$(prefix+'RailwayOrg');
    if(el)el.addEventListener('change',()=>selectOrg(prefix,el.value));
  }
  function renderDivision(prefix,org){
    const s=getState(prefix),wrap=$(prefix+'RailwayDivisionWrap');
    if(!wrap)return;
    if(!org){
      wrap.innerHTML=selectField(prefix,'Division','Office / Depot / Workshop',s.division,[],'පළමුව Sub Department / Unit තෝරන්න.','Office / Depot / Workshop තෝරන්න');
      return;
    }
    const options=[];
    (org.divisions||[]).forEach(name=>options.push({value:name,label:name+' · Division'}));
    ['Office','Depot','Workshop','Other'].forEach(name=>options.push({value:name,label:name==='Other'?'Other / වෙනත්':name}));
    const selected=s.division&&options.some(x=>x.value===s.division)?s.division:'';
    if(s.division&&!selected)options.push({value:s.division,label:s.division+' · previously saved'});
    wrap.innerHTML=selectField(prefix,'Division','Office / Depot / Workshop / Division',selected||s.division,options,'Office / Depot / Workshop තෝරාගත හැකියි. නිල division තිබේ නම් ඒවාද ලැයිස්තුගත කර ඇත.','ස්ථානය / අංශය තෝරන්න')+
      field(prefix,'DivisionDetail','Office / Depot / Workshop name (optional) / නම (අමතරව)',s.divisionDetail,'උදා: Ratmalana Workshop / Colombo Stores');
    const el=$(prefix+'RailwayDivision');
    if(el)el.addEventListener('change',()=>{s.division=el.value;});
    const detail=$(prefix+'RailwayDivisionDetail');
    if(detail)detail.addEventListener('input',()=>{s.divisionDetail=detail.value;});
  }
  function roleBadge(role,orgId){
    const status=role.evidenceStatus||'previous_phase';
    if(status==='user_suggested_unverified')return ' · ඔබ සඳහන් කළ නම / තහවුරු කරන්න';
    if(status==='historical_only')return ' · Historical';
    if(status==='category_only'||status==='title_category_pending'||status==='title_only'||status==='title_category_pending')return ' · Grade pending';
    if(role.home==='ORG-UNASSIGNED'&&orgId!=='ORG-UNASSIGNED')return ' · Department not mapped';
    if(role.salaryMappingStatus==='pending')return ' · Salary mapping pending';
    if(role.salaryMappingStatus==='category_crosswalk'||role.salaryMappingStatus==='direct_category_crosswalk')return ' · Category salary crosswalk';
    if(role.salaryMappingStatus==='category_scale_verified_grade_pending')return ' · Grade pending';
    return '';
  }
  function rolesForOrg(org){
    if(!org)return [];
    if(org.id==='ORG-UNASSIGNED')return data.designations.filter(x=>x.home==='ORG-UNASSIGNED');
    return data.designations.filter(x=>x.home===org.id||x.home==='ORG-UNASSIGNED');
  }
  function renderDesignation(prefix,org){
    const s=getState(prefix),wrap=$(prefix+'RailwayDesignationWrap');
    if(!wrap)return;
    if(!org){
      wrap.innerHTML=selectField(prefix,'Designation','Designation / තනතුර',s.designationId,[],'Sub Department / Unit එකක් තෝරන්න.','Designation තෝරන්න');
      return;
    }
    const allRoles=rolesForOrg(org);
    const filtered=allRoles.filter(role=>(role.name+' '+(role.category||'')).toLowerCase().includes((s.designationQuery||'').toLowerCase()));
    const items=filtered.map(role=>({value:role.id,label:role.name+roleBadge(role,org.id)}));
    items.push({value:'__CUSTOM__',label:'My designation is not listed / වෙනත් තනතුරක්'});
    wrap.innerHTML='<div class="railway-profile-field"><label for="'+prefix+'RailwayDesignationSearch">Search designation / තනතුර සොයන්න</label><input id="'+prefix+'RailwayDesignationSearch" class="railway-profile-search" type="search" autocomplete="off" placeholder="Type to filter jobs / තනතුරේ නම ලියන්න" value="'+esc(s.designationQuery||'')+'"></div>'+
      selectField(prefix,'Designation','Designation / තනතුර',s.designationId,items,'තෝරාගත් Sub Department එකේ තනතුරු සහ අංශය තහවුරු නොකළ වෙනත් තනතුරු පෙන්වයි.','තනතුර තෝරන්න')+
      '<div id="'+prefix+'RailwayDesignationDetail"></div>';
    const search=$(prefix+'RailwayDesignationSearch');
    if(search)search.addEventListener('input',()=>{
      s.designationQuery=search.value;
      const current=s.designationId;
      const newRoles=allRoles.filter(role=>(role.name+' '+(role.category||'')).toLowerCase().includes(s.designationQuery.toLowerCase()));
      const newItems=newRoles.map(role=>({value:role.id,label:role.name+roleBadge(role,org.id)}));
      newItems.push({value:'__CUSTOM__',label:'My designation is not listed / වෙනත් තනතුරක්'});
      setOptions(prefix+'RailwayDesignation',newItems,current,'තනතුර තෝරන්න');
    });
    const select=$(prefix+'RailwayDesignation');
    if(select)select.addEventListener('change',()=>{
      const selected=select.value;
      s.designationId=selected;
      if(selected==='__CUSTOM__'){
        s.designationName='';
        s.categoryId='';s.categoryName='';s.categoryManual=false;s.grade='';s.gradeManual=false;
        renderCustomDesignation(prefix);
      }else{
        const role=getRoleById(selected);
        s.designationName=role?role.name:'';
        s.categoryId=role&&role.categoryId||'';
        s.categoryName=role&&role.category||'';
        s.categoryManual=false;s.grade='';s.gradeManual=false;
        setLegacy(prefix,s.designationName);
      }
      renderCategoryGrade(prefix,getRoleById(s.designationId));
    });
    if(s.designationId==='__CUSTOM__')renderCustomDesignation(prefix);
    else if(s.designationId&&s.designationName&&!getRoleById(s.designationId)){
      s.designationId='__CUSTOM__';renderCustomDesignation(prefix);
    }else{
      const role=getRoleById(s.designationId);
      if(role){const detail=$(prefix+'RailwayDesignationDetail');if(detail)detail.innerHTML='<small class="railway-profile-selected">'+esc(role.name)+'</small>';}
    }
  }
  function renderCustomDesignation(prefix){
    const s=getState(prefix),wrap=$(prefix+'RailwayDesignationDetail');
    if(!wrap)return;
    wrap.innerHTML=field(prefix,'DesignationCustom','Enter exact job title / පත්වීම් ලිපියේ ඇති තනතුර',s.designationName,'උදා: appointment letter එකේ ඇති සම්පූර්ණ නම');
    const input=$(prefix+'RailwayDesignationCustom');
    if(input)input.addEventListener('input',()=>{s.designationName=input.value;s.designationId=input.value?'CUSTOM':'';setLegacy(prefix,input.value);renderCategoryGrade(prefix,null);});
  }
  function renderCategoryGrade(prefix,role){
    const s=getState(prefix),cw=$(prefix+'RailwayCategoryWrap'),gw=$(prefix+'RailwayGradeWrap');
    if(!cw||!gw)return;
    if(!s.designationName&&!role){
      cw.innerHTML=selectField(prefix,'Category','Service Category / සේවා කාණ්ඩය','',[],'තනතුර තෝරන්න.','Service Category තෝරන්න');
      gw.innerHTML=selectField(prefix,'Grade','Grade / ශ්‍රේණිය','',[],'තනතුර තෝරන්න.','Grade තෝරන්න');
      return;
    }
    const cats=role&&role.categoryId?data.categories.filter(x=>x.id===role.categoryId):data.categories;
    const catItems=cats.map(x=>({value:x.id,label:x.name}));
    catItems.push({value:'__CUSTOM__',label:'Other / Manual category'});
    const categorySelected=role&&role.categoryId?role.categoryId:(s.categoryManual?'__CUSTOM__':s.categoryId);
    cw.innerHTML=selectField(prefix,'Category','Service Category / සේවා කාණ්ඩය',categorySelected,catItems,
      role&&role.categoryId?'Master Data හි සම්බන්ධ කළ category එක පෙන්වයි.':'තහවුරු කළ category එකක් නොමැති නම් profile එකට පමණක් තෝරන්න.',
      'Service Category තෝරන්න')+'<div id="'+prefix+'RailwayCategoryDetail"></div>';
    const catSelect=$(prefix+'RailwayCategory');
    if(catSelect)catSelect.addEventListener('change',()=>{
      const found=data.categories.find(x=>x.id===catSelect.value);
      s.categoryId=found?found.id:(catSelect.value==='__CUSTOM__'?'CUSTOM':'');
      s.categoryName=found?found.name:'';
      s.categoryManual=catSelect.value==='__CUSTOM__';
      if(s.categoryManual){
        const target=$(prefix+'RailwayCategoryDetail');
        if(target)target.innerHTML=field(prefix,'CategoryCustom','Enter service category / සේවා කාණ්ඩය ලියන්න','','Manual profile detail only');
        const input=$(prefix+'RailwayCategoryCustom');
        if(input)input.addEventListener('input',()=>{s.categoryName=input.value;s.categoryId=input.value?'CUSTOM':'';});
      }else{
        const target=$(prefix+'RailwayCategoryDetail');if(target)target.innerHTML='';
      }
    });
    const grades=role&&Array.isArray(role.grades)?role.grades:[];
    let gradeItems=[];
    let gradeNote='';
    if(grades.length){
      gradeItems=grades.map(x=>({value:x,label:x}));
      gradeNote=role.gradeNote||'තනතුර සඳහා source research එකේ හමු වූ Grade පමණක් පෙන්වයි.';
    }else{
      gradeItems=MANUAL_GRADES.map(x=>({value:x,label:x+' · manual / තහවුරු කරන්න'}));
      gradeNote=role&&role.gradeNote?role.gradeNote:'මෙම තනතුරට නිල Grade mapping එක තහවුරු කර නැත. ඔබගේ appointment letter / service record අනුව පමණක් තෝරන්න. මෙය salary calculation වෙනස් නොකරයි.';
    }
    gradeItems.push({value:'__CUSTOM__',label:'Other grade / වෙනත් ශ්‍රේණියක්'});
    const gradeSelected=grades.includes(s.grade)?s.grade:(s.grade?'__CUSTOM__':'');
    gw.innerHTML=selectField(prefix,'Grade','Grade / ශ්‍රේණිය',gradeSelected,gradeItems,gradeNote,'Grade තෝරන්න')+
      '<div id="'+prefix+'RailwayGradeDetail"></div>';
    const gradeSelect=$(prefix+'RailwayGrade');
    if(gradeSelect)gradeSelect.addEventListener('change',()=>{
      if(gradeSelect.value==='__CUSTOM__'){
        s.gradeManual=true;
        const target=$(prefix+'RailwayGradeDetail');
        if(target)target.innerHTML=field(prefix,'GradeCustom','Enter exact grade / ශ්‍රේණිය ලියන්න',s.grade,'උදා: Grade V / Grade IV / Special Grade');
        const input=$(prefix+'RailwayGradeCustom');
        if(input)input.addEventListener('input',()=>{s.grade=input.value;s.gradeManual=true;});
      }else{
        s.grade=gradeSelect.value;s.gradeManual=false;
        const target=$(prefix+'RailwayGradeDetail');if(target)target.innerHTML='';
      }
    });
    if(!grades.length&&s.grade){
      const target=$(prefix+'RailwayGradeDetail');
      if(target){target.innerHTML=field(prefix,'GradeCustom','Enter exact grade / ශ්‍රේණිය ලියන්න',s.grade,'Manual grade — confirm against service record');}
      const input=$(prefix+'RailwayGradeCustom');
      if(input)input.addEventListener('input',()=>{s.grade=input.value;s.gradeManual=true;});
    }
  }
  function renderDependents(prefix){
    const s=getState(prefix),org=getOrgById(s.orgId)||null;
    renderDivision(prefix,org);
    renderDesignation(prefix,org);
    renderCategoryGrade(prefix,getRoleById(s.designationId));
  }
  function selectOrg(prefix,id){
    const s=getState(prefix),org=getOrgById(id);
    if(s.orgId!==id){
      s.division='';s.divisionDetail='';
      s.designationId='';s.designationName='';s.designationQuery='';
      s.categoryId='';s.categoryName='';s.categoryManual=false;s.grade='';s.gradeManual=false;
      setLegacy(prefix,'');
    }
    s.orgId=org?org.id:(id?'CUSTOM':'');
    s.orgName=org?org.name:'';
    s.orgType=org?org.type:'';
    renderDependents(prefix);
    if(org&&org.type==='candidate')status(prefix,'Procurement entry එක research source එකේ classification conflict එකක් ලෙස සලකුණු කර ඇත. මෙය confirmed Sub Department එකක් නොවේ.',true);
    else if(org&&org.type==='unmapped')status(prefix,'මෙම සමූහයේ තනතුරු Department/Sub Department එකකට නිශ්චිතව සම්බන්ධ කර නැත. Appointment / service record එක අනුව තහවුරු කරන්න.',true);
    else if(org)status(prefix,'තෝරාගත් Sub Department / Unit එකේ තනතුරු සහ අංශය තෝරන්න. Unmapped roles තෝරාගතහොත් ඒවා වෙනම සලකුණු කර ඇත.',false);
    else status(prefix,'');
  }
  function hydrate(prefix,p){
    if(!data||!mount(prefix))return;
    const s=getState(prefix),v=p||{};
    s.orgId=clean(v.railwayOrganisationId);
    s.orgName=clean(v.railwayOrganisationName);
    s.orgType=clean(v.railwayOrganisationType);
    s.division=clean(v.railwayDivision);
    s.divisionDetail=clean(v.railwayWorkplaceDetail);
    if(s.division.includes(' — ')){
      const parts=s.division.split(' — ');
      s.division=parts.shift();s.divisionDetail=s.divisionDetail||parts.join(' — ');
    }
    s.designationId=clean(v.railwayDesignationId);
    s.designationName=clean(v.railwayDesignationName||v.designation);
    s.categoryId=clean(v.railwayServiceCategoryId);
    s.categoryName=clean(v.railwayServiceCategoryName);
    s.grade=clean(v.railwayGrade);
    if(s.orgId&&!getOrgById(s.orgId))s.orgId='';
    if(!s.orgId&&s.orgName){const restored=getOrgByName(s.orgName);if(restored){s.orgId=restored.id;s.orgType=restored.type;}}
    if(!s.orgId&&s.orgName)s.orgId='ORG-UNASSIGNED';
    const org=getOrgById(s.orgId);
    if(org){
      const orgSelect=$(prefix+'RailwayOrg');
      if(orgSelect)orgSelect.value=org.id;
    }
    if(!s.designationId&&s.designationName){
      const match=getRoleByName(s.designationName,s.orgId);
      if(match)s.designationId=match.id;else s.designationId='__CUSTOM__';
    }
    if(s.designationId==='CUSTOM')s.designationId='__CUSTOM__';
    renderDependents(prefix);
    setLegacy(prefix,s.designationName);
    if(org&&org.type==='candidate')status(prefix,'Procurement Sub Department entry එක candidate classification එකක් පමණි.',true);
    else if(org&&org.type==='unmapped')status(prefix,'Department/Sub Department mapping එක තහවුරු නොකළ තනතුරු තෝරාගෙන තිබිය හැකියි.',true);
  }
  function capture(prefix){
    if(!data)return {};
    const s=getState(prefix);
    return {
      designation:s.designationName,
      railwayOrganisationId:s.orgId,
      railwayOrganisationName:s.orgName,
      railwayOrganisationType:s.orgType,
      railwayDivision:s.divisionDetail?s.division+' — '+s.divisionDetail:s.division,
      railwayWorkplaceDetail:s.divisionDetail,
      railwayDesignationId:s.designationId,
      railwayDesignationName:s.designationName,
      railwayServiceCategoryId:s.categoryId,
      railwayServiceCategoryName:s.categoryName,
      railwayGrade:s.grade
    };
  }
  function installResearchReference(){
    const assets=[
      {id:'salaryProRailwayResearchLoader',src:'./railway-research-reference.js'},
      {id:'salaryProRailwayResearchSallyBridge',src:'./railway-research-reference-bridge.js'}
    ];
    assets.forEach(asset=>{
      if(document.getElementById(asset.id))return;
      const script=document.createElement('script');
      script.id=asset.id;
      script.src=asset.src;
      script.async=true;
      (document.body||document.head||document.documentElement).appendChild(script);
    });
  }
  function buildProfileDataFromCanonical(master,legacy){
    const legacyRoles=new Map((legacy?.designations||[]).map(role=>[role.id,role]));
    const categoryMap=new Map((master.service_categories||[]).map(category=>[category.id,category]));
    const organisations=[];
    const org=master.organisation||{};
    (org.sub_departments||[]).forEach(item=>organisations.push({
      id:item.id,name:item.name_en,si:item.name_si_working||'',type:item.status==='classification_conflict_pending'?'candidate':'subDepartment',
      status:item.status||'unverified',divisions:Array.isArray(item.divisions)?item.divisions:[]
    }));
    (org.units||[]).forEach(item=>organisations.push({
      id:item.id,name:item.name_en,si:item.name_si_working||'',type:'unit',status:item.status||'listed_in_research',divisions:[]
    }));
    organisations.push({id:'ORG-UNASSIGNED',name:'Other / Department Not Confirmed',si:'වෙනත් / අංශය තහවුරු කර නැත',type:'unmapped',status:'department_mapping_pending',divisions:[]});
    const designations=(master.designations||[]).map(role=>{
      const old=legacyRoles.get(role.id)||{};
      const verification=String(role.verification_status||'').toLowerCase();
      let evidenceStatus='research_reference';
      if(/user_suggested/.test(verification))evidenceStatus='user_suggested_unverified';
      else if(/histor/.test(verification))evidenceStatus='historical_only';
      else if(/category.*pending|salary.*pending|grade.*pending|official_scheme_title_index_only|title_only/.test(verification))evidenceStatus=role.service_category_id?'category_only':'title_only';
      const category=categoryMap.get(role.service_category_id);
      return {
        id:role.id,name:role.name_en||role.id,home:old.home||role.organisation_home_id||'ORG-UNASSIGNED',
        categoryId:role.service_category_id||null,category:category?.name_en||category?.name||null,
        grades:Array.isArray(old.grades)&&old.grades.length?old.grades:(Array.isArray(role.verified_grades)?role.verified_grades:[]),
        gradeEvidenceStatus:old.gradeEvidenceStatus||role.verification_status||'pending',
        evidenceStatus,salaryMappingStatus:role.salary_mapping_status||'pending',
        gradeNote:old.gradeNote||role.classification_notes||role.notes||'Verify grade against the employee service record.',
        sourceNote:(role.source_ids||[]).join(', '),aliases:Array.isArray(role.aliases_en)?role.aliases_en:[]
      };
    });
    return {version:master.version,asOf:master.verified_as_of||'2026-12-15',organisations,designations,categories:(master.service_categories||[]).map(x=>({id:x.id,name:x.name_en||x.name||x.id})),researchMetadata:{source:'Canonical Railway Master Research Database',profileOnly:true}};
  }
  function initialise(){
    installStyles();
    installResearchReference();
    Promise.all([
      fetch(DATA_URL,{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('Legacy profile fallback unavailable: '+r.status);return r.json();}),
      Promise.resolve().then(()=>window.SalaryProRailwaySalaryTools?.loadDatabase?.()).catch(error=>{
        console.warn('Canonical Railway Research Database unavailable; using the legacy profile reference.',error);
        return null;
      })
    ]).then(([legacy,master])=>{
      if(!legacy||!Array.isArray(legacy.designations))throw new Error('Legacy profile fallback is invalid.');
      if(master&&master.version==='1.2.3'&&Array.isArray(master.designations)&&master.designations.length===94){
        data=buildProfileDataFromCanonical(master,legacy);
        window.SalaryProDiagnostics?.record?.('info','railway_profile.canonical_master_loaded',{version:master.version,designations:data.designations.length,categories:data.categories.length});
      }else{
        data=legacy;
        window.SalaryProDiagnostics?.record?.('warn','railway_profile.legacy_fallback_used',{reason:'Canonical research database unavailable'});
      }
      ['g','p'].forEach(prefix=>hydrate(prefix,getProfile()));
      window.SalaryProRailwayProfile.ready=true;
    }).catch(error=>{
      console.error('Railway Master Data profile selectors:',error);
      ['g','p'].forEach(prefix=>status(prefix,'Railway Master Data could not be loaded. Existing profile fields remain available.',true));
    });
  }
  function hydrateFromCurrentState(prefix){
    if(!data)return false;
    hydrate(prefix,getProfile());
    return true;
  }
  window.SalaryProRailwayProfile={
    ready:false,hydrate,hydrateFromCurrentState,capture,
    getDesignationsForOrganisation:id=>data?data.designations.filter(x=>x.home===id||x.home==='ORG-UNASSIGNED'):[],
    getData:()=>data
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialise,{once:true});else initialise();
})();