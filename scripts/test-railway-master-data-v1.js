'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function existingPath(candidates) {
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('Could not locate required Railway master data/test asset.');
  return found;
}

async function main() {
  const dataPath = process.argv[2] || existingPath([
    path.join(__dirname, '..', 'www', 'data', 'railway-profile-reference-v1.json')
  ]);
  const helperPath = existingPath([
    path.join(__dirname, '..', 'www', 'js', 'railway-profile-master.js')
  ]);
  const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

  assert.equal(data.v, '1.0.2', 'Unexpected reference data version');
  assert.equal(data.roles.length, 93, 'Expected 93 designation records including MT-02 Electrical and Assistant Director (Cost)');
  assert.equal(data.departments.length, 8, 'Expected 8 confirmed sub-departments');
  assert.equal(data.units.length, 7, 'Expected 7 units');
  assert.equal(data.categories.length, 19, 'Expected 19 service-category labels');
  assert.ok(data.grades.length >= 6, 'Grade suggestions missing');

  const ids = new Set();
  for (const role of data.roles) {
    assert.ok(role && typeof role.i === 'string' && role.i.trim(), 'Designation ID missing');
    assert.ok(!ids.has(role.i), 'Duplicate designation ID: ' + role.i);
    ids.add(role.i);
    assert.ok(typeof role.n === 'string' && role.n.trim(), 'Designation name missing for ' + role.i);
    assert.ok(Array.isArray(role.g), 'Grade list missing for ' + role.i);
    assert.ok(role.c === null || data.categories.includes(role.c), 'Unlisted category for ' + role.i);
    assert.ok(!Object.hasOwn(role, 'salaryCode'), 'Salary mapping must not be in profile reference: ' + role.i);
  }

  const basicTechnicians = data.roles.filter((role) => role.n.startsWith('Basic Technician ('));
  assert.equal(basicTechnicians.length, 9, 'Expected 9 Basic Technician specialties');
  assert.ok(basicTechnicians.every((role) => role.s === 'MT-01'), 'Basic Technician MT-01 scheme mapping changed');
  const driverAssistant = data.roles.find((role) => role.n === 'Railway Engine Driver Assistant');
  assert.ok(driverAssistant && driverAssistant.s === null, 'Driver Assistant must not inherit Basic Technician MT-01 scheme');
  const security = data.roles.find((role) => role.n === 'Railway Security Service – Male/Female');
  assert.ok(security && security.g.includes('Grade III'), 'Railway Security Grade III entry missing');

  const costDirector = data.roles.find((role) => role.i === 'POST-ASST-DIRECTOR-COST');
  assert.ok(costDirector, 'Assistant Director (Cost) profile reference missing');
  assert.equal(costDirector.c, 'Executive Service Category – Sri Lanka Railways');

  const electrical = data.roles.find((role) => role.i === 'POST-RTMA-ELEC');
  assert.ok(electrical, 'MT-02 Railway Technical Management Assistant (Electrical) missing');
  assert.equal(electrical.c, 'Management Assistant Technical Segment 02');
  assert.ok(electrical.s.startsWith('MT-02'), 'Electrical recruitment scheme reference missing');
  assert.ok(electrical.aliases.includes('Railway Technological Assistant (Electrical)'),
    'Historical Gazette title alias missing');

  // Static integration checks: profile fields are wired into save/restore/preview.
  const indexPath = path.join(__dirname, '..', 'www', 'index.html');
  if (fs.existsSync(indexPath)) {
    const html = fs.readFileSync(indexPath, 'utf8');
    for (const id of ['p_railwaySubdepartment', 'p_railwayUnit', 'p_railwayServiceCategory',
      'p_railwayGrade', 'p_railwayRecruitmentSchemeCode', 'p_railwayDesignationId']) {
      assert.ok(html.includes('id="' + id + '"'), 'Profile field missing from index.html: ' + id);
    }
    assert.ok(html.includes('id="p_designation" list="railwayDesignationOptions"'),
      'Existing free-text designation field was not preserved with suggestions');
    assert.ok(html.includes('function profileError(p)'), 'Original profile validation function missing');
    assert.ok(html.includes('const profileComplete=()=>'), 'Original profile completion gate missing');
    assert.ok(html.includes('profilePhotoError(p)||profileError(p)||profileDobGenderError(p)'),
      'Original required profile validation call changed');
    assert.ok(html.includes('./js/railway-profile-master.js'), 'Profile helper script not loaded');
    assert.ok(html.includes("['Service Grade',p.railwayGrade]"), 'Profile preview not wired to optional fields');
  }

  // Minimal DOM harness verifies the profile helper's autofill safety behavior.
  function makeElement() {
    return {
      value: '', dataset: {}, children: [], listeners: {}, textContent: '',
      replaceChildren() { this.children = []; },
      appendChild(child) { this.children.push(child); },
      addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); },
      dispatch(type) { for (const callback of this.listeners[type] || []) callback({ target: this }); }
    };
  }
  const idsToCreate = [
    'p_designation', 'p_railwayDesignationId', 'p_railwayServiceCategory',
    'p_railwayRecruitmentSchemeCode', 'p_railwayGrade', 'p_railwayMasterStatus',
    'railwayDesignationOptions', 'railwaySubdepartmentOptions', 'railwayUnitOptions',
    'railwayServiceCategoryOptions', 'railwayGradeOptions'
  ];
  const elements = Object.fromEntries(idsToCreate.map((id) => [id, makeElement()]));
  const document = {
    readyState: 'complete',
    getElementById: (id) => elements[id] || null,
    createElement: () => makeElement()
  };
  const window = { loadProfile() {} };
  const fetch = async () => ({ ok: true, json: async () => data });
  vm.runInNewContext(fs.readFileSync(helperPath, 'utf8'), {
    document, window, fetch, console, Set, Object, Array, String
  }, { filename: helperPath });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(elements.railwayDesignationOptions.children.length,
    new Set(data.roles.flatMap((role) => [role.n, ...(Array.isArray(role.aliases) ? role.aliases : [])])).size,
    'Unique designation suggestions and aliases not loaded');
  elements.p_designation.value = 'Basic Technician (Lineman)';
  elements.p_designation.dispatch('change');
  assert.equal(elements.p_railwayDesignationId.value, 'POST-BT-1');
  assert.equal(elements.p_railwayServiceCategory.value, 'Management Assistant Technical Segment 03');
  assert.equal(elements.p_railwayRecruitmentSchemeCode.value, 'MT-01');

  // Simulate an app restart: persisted ID remains, but JS markers are gone.
  delete elements.p_railwayServiceCategory.dataset.railwayAutoValue;
  delete elements.p_railwayRecruitmentSchemeCode.dataset.railwayAutoValue;

  // Switching designation must clear only the previous automatic mapping.
  elements.p_designation.value = 'Station Master';
  elements.p_designation.dispatch('change');
  assert.equal(elements.p_railwayDesignationId.value, 'POST-STATION-MASTER');
  assert.equal(elements.p_railwayServiceCategory.value, '');
  assert.equal(elements.p_railwayRecruitmentSchemeCode.value, '');

  // A value the employee manually enters must survive future designation matches.
  elements.p_railwayServiceCategory.value = 'My manually verified category';
  elements.p_railwayServiceCategory.dispatch('input');
  elements.p_designation.value = 'Basic Technician (Carpenter)';
  elements.p_designation.dispatch('change');
  assert.equal(elements.p_railwayServiceCategory.value, 'My manually verified category');
  assert.equal(elements.p_railwayRecruitmentSchemeCode.value, 'MT-01');

  elements.p_railwayGrade.value = '';
  elements.p_designation.value = 'Instructor';
  elements.p_designation.dispatch('change');
  assert.equal(elements.p_railwayGrade.value, 'Grade III');
  elements.p_designation.value = 'General Manager of Railways';
  elements.p_designation.dispatch('change');
  assert.equal(elements.p_railwayGrade.value, '', 'Stale auto-filled grade was not cleared');

  // Reset the intentionally manual value before checking Electrical auto-fill.
  elements.p_railwayServiceCategory.value = '';
  delete elements.p_railwayServiceCategory.dataset.railwayAutoValue;

  // The Electrical designation and its historical Gazette title alias use MT-02.
  elements.p_designation.value = 'Railway Technical Management Assistant (Electrical)';
  elements.p_designation.dispatch('change');
  assert.equal(elements.p_railwayDesignationId.value, 'POST-RTMA-ELEC');
  assert.equal(elements.p_railwayServiceCategory.value, 'Management Assistant Technical Segment 02');
  assert.ok(elements.p_railwayRecruitmentSchemeCode.value.startsWith('MT-02'));
  assert.equal(elements.p_railwayGrade.value, '');
  elements.p_designation.value = 'Railway Technological Assistant (Electrical)';
  elements.p_designation.dispatch('change');
  assert.equal(elements.p_railwayDesignationId.value, 'POST-RTMA-ELEC');

  // Duplicate official titles must never map to the first arbitrary row.
  elements.p_designation.value = 'Chief Mechanical Engineer';
  elements.p_designation.dispatch('change');
  assert.equal(elements.p_railwayDesignationId.value, '');
  assert.ok(elements.p_railwayMasterStatus.textContent.includes('multiple official records'));

  console.log(JSON.stringify({
    result: 'PASS', version: data.v, designationCount: data.roles.length,
    serviceCategoryCount: data.categories.length, departmentCount: data.departments.length,
    unitCount: data.units.length, profileAutofillHarness: 'PASS',
    manualValuesPreserved: true, salaryCalculationRulesIncluded: false
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
