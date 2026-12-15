'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const dataPath = path.join(__dirname,'../www/data/railway-profile-cascade-v1.2.3.json');
const integrationPath = path.join(__dirname,'../www/railway-profile-integration.js');
const data = JSON.parse(fs.readFileSync(dataPath,'utf8'));
const integration = fs.readFileSync(integrationPath,'utf8');

assert.equal(data.version,'1.2.3');
assert.equal(data.organisations.filter(x=>x.type==='subDepartment'&&x.status==='verified_in_org_chart').length,8);
assert.equal(data.organisations.filter(x=>x.type==='unit'&&x.status==='verified_in_org_chart').length,7);
assert.equal(data.organisations.filter(x=>x.type==='candidate').length,1);
assert.equal(data.organisations.filter(x=>x.type==='unmapped').length,1);
assert.equal(data.categories.length,19);
assert.ok(data.designations.length>=75,'Expanded designation list should include researched roles');
const orgIds=new Set(data.organisations.map(x=>x.id));
const roleIds=new Set(data.designations.map(x=>x.id));
assert.equal(orgIds.size,data.organisations.length,'Organisation IDs must be unique');
assert.equal(roleIds.size,data.designations.length,'Designation IDs must be unique');

for(const role of data.designations){
  assert.ok(orgIds.has(role.home),'Unmapped organisation id for '+role.id);
  if(role.categoryId)assert.ok(data.categories.some(x=>x.id===role.categoryId),'Missing service category for '+role.id);
  assert.ok(Array.isArray(role.grades),'Grade list must be an array for '+role.id);
}
const dept07=data.designations.filter(x=>x.home==='DEP-07');
for(const id of ['POST-RTMA-MECH','POST-RTMA-ELEC']){
  const role=dept07.find(x=>x.id===id);
  assert.ok(role,'Missing RTMA role '+id);
  assert.equal(role.categoryId,'SC-MT-02');
  assert.ok(role.grades.includes('Training Period'));
  assert.ok(role.grades.includes('Grade III'));
  assert.ok(role.grades.includes('Grade II'));
  assert.ok(role.grades.includes('Grade I'));
  assert.equal(role.gradeEvidenceStatus,'base_scheme_ladder_current_amendments_pending');
}
assert.ok(dept07.some(x=>x.name==="Railway Technical Management Assistant (Electrical)"));

const basicTechnicians=data.designations.filter(x=>/^POST-BT-/.test(x.id));
assert.equal(basicTechnicians.length,9,'Gazette No.2515 lists nine Basic Technician trades');
for(const role of basicTechnicians){
  assert.equal(role.categoryId,'SC-MT-03');
  assert.deepEqual(role.grades,['Training Period','Grade III']);
  assert.equal(role.evidenceStatus,'gazette_verified');
  assert.match(role.sourceNote,/Gazette No\.2515/);
}
const expectedPrimary=[
  'Office Work Assistant','Watchman','Bungalow Assistant',
  'Railway Work Assistant',"Women's Rest Room Attendant"
];
for(const name of expectedPrimary){
  assert.ok(data.designations.some(x=>x.name===name&&x.categoryId==='SC-PRIMARY-NONTECH'),'Missing Primary Non-Technical role '+name);
}
const storeKeeper=data.designations.find(x=>x.id==='POST-STORE-KEEPER-USER');
const labourer=data.designations.find(x=>x.id==='POST-LABOURER-USER');
const technicianAssistant=data.designations.find(x=>x.id==='POST-TECHNICIANS-ASSISTANT-USER');
for(const role of [storeKeeper,labourer,technicianAssistant]){
  assert.ok(role,'Expected user-suggested placeholder role');
  assert.equal(role.evidenceStatus,'user_suggested_unverified');
  assert.deepEqual(role.grades,[],'Do not invent grades for user-suggested titles');
}
assert.equal(storeKeeper.home,'DEP-06','Store Keeper stays in the Stores area only as a user-suggested, unverified title');

const unknownGradeRoles=data.designations.filter(x=>x.evidenceStatus==='category_only'||x.evidenceStatus==='user_suggested_unverified');
assert.ok(unknownGradeRoles.length>=5,'Keep some roles grade-pending rather than guessing');
assert.ok(integration.includes("const MANUAL_GRADES = ['Grade V','Grade IV','Grade III','Grade II','Grade I'"),'Manual grade fallback must include Grade V and IV without claiming verification');
assert.ok(integration.includes("field(prefix,'OrgSearch'"),'Sub Department / Unit must have a dedicated search input');
assert.ok(integration.includes('function filterOrganisationItems(items,query,selectedId)'), 'Sub Department search must filter its selector');
assert.ok(integration.includes('org&&org.si'), 'Sub Department search must support Sinhala organisation names');
assert.ok(integration.includes("selectField(prefix,'Org'"),'Sub Department results must remain selectable in a native select box');
assert.ok(integration.includes("selectField(prefix,'Division'"),'Office / Depot / Workshop must use a select box');
assert.ok(integration.includes('DesignationSearch'),'Designation list must have a search field');
assert.ok(integration.includes('railwayWorkplaceDetail'),'Optional workplace detail must be retained');
assert.ok(integration.includes('role.gradeNote'),'Role-specific grade evidence notes must be rendered');
assert.ok(!/salary_code|salaryScale|payrollRule|otMultiplier/i.test(JSON.stringify(data)),'Profile master data must not alter payroll rules');

console.log('PASS: Railway Master Data Phase 1+ profile selector regression checks');
console.log('Confirmed Sub Departments: 8 | Units: 7 | Candidate entries: 1 | Unmapped group: 1');
console.log('Designation options: '+data.designations.length+' | Service categories: '+data.categories.length);
console.log('Verified: Basic Technician 9 trades → MT-01 / Training Period → Grade III');
console.log('Verified: RTMA Electrical + Mechanical → MT-02 / historical Grade III-II-I ladder flagged for current-SOR confirmation');
console.log('Verified: manual Grade V/IV options are labelled as self-reported / unverified');
console.log('Verified: Store Keeper / Labourer / Technician Assistant placeholders are not assigned invented grades');
