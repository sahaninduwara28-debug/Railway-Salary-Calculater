'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const file = path.join(__dirname,'../www/data/railway-profile-cascade-v1.2.3.json');
const data = JSON.parse(fs.readFileSync(file,'utf8'));
assert.equal(data.version,'1.2.3');
assert.equal(data.organisations.filter(x=>x.type==='subDepartment'&&x.status==='verified_in_org_chart').length,8);
assert.equal(data.organisations.filter(x=>x.type==='unit'&&x.status==='verified_in_org_chart').length,7);
assert.equal(data.organisations.filter(x=>x.type==='candidate').length,1);
assert.equal(data.designations.length,33);
assert.equal(data.categories.length,19);
const orgIds=new Set(data.organisations.map(x=>x.id));
const roleIds=new Set(data.designations.map(x=>x.id));
assert.equal(orgIds.size,data.organisations.length);
assert.equal(roleIds.size,data.designations.length);
for(const role of data.designations){
  assert.ok(orgIds.has(role.home),\`Unmapped organisation for \${role.id}\`);
  if(role.categoryId)assert.ok(data.categories.some(x=>x.id===role.categoryId),\`Missing category for \${role.id}\`);
  assert.deepEqual(Object.keys(role).sort(),['category','categoryId','grades','home','id','name'].sort());
}
const mech=data.designations.filter(x=>x.home==='DEP-07');
assert.deepEqual(mech.map(x=>x.name).sort(),['Chief Mechanical Engineer','Engineer – Mechanical','Railway Technical Management Assistant (Electrical)','Railway Technical Management Assistant (Mechanical)'].sort());
const rtmaMechanical=mech.find(x=>x.id==='POST-RTMA-MECH');
const rtmaElectrical=mech.find(x=>x.id==='POST-RTMA-ELEC');
for(const rtma of [rtmaMechanical,rtmaElectrical]){
  assert.equal(rtma.categoryId,'SC-MT-02');
  assert.equal(rtma.category,'Management Assistant Technical Segment 02');
  assert.deepEqual(rtma.grades,['Training Period','Grade III']);
}
assert.equal(mech.filter(x=>x.categoryId==='SC-MT-02').length,2);
assert.equal(mech.filter(x=>x.grades.length).length,2);
assert.ok(!/salary_code|salaryScale|recruitment_scheme|pay_scale/i.test(JSON.stringify(data)));
console.log('PASS: Railway Master Data Phase 1 profile cascade data checks');
console.log('Confirmed Sub Departments: 8 | Units: 7 | Candidate entries: 1');
console.log('Mapped designations: 33 | Service categories: 19');
console.log('DEP-07 cascade: 4 roles; Mechanical and Electrical RTMA both map to MT-02 + Training Period / Grade III');
