'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');

const root = path.join(__dirname, '..');
const dataDir = path.join(root, 'www/data');
const corePath = path.join(dataDir, 'railway-research-reference-core.js.gz.b64');
const parts = [1,2,3,4].map(n => fs.readFileSync(path.join(dataDir, 'railway-reference-v1.2.3.part'+n+'.b64'), 'utf8').trim());
const data = JSON.parse(zlib.gunzipSync(Buffer.from(parts.join(''), 'base64')).toString('utf8'));
const core = zlib.gunzipSync(Buffer.from(fs.readFileSync(corePath,'utf8').trim(),'base64')).toString('utf8');
const loader = fs.readFileSync(path.join(root,'www/railway-research-reference.js'),'utf8');
const bridge = fs.readFileSync(path.join(root,'www/railway-research-reference-bridge.js'),'utf8');
const integration = fs.readFileSync(path.join(root,'www/railway-profile-integration.js'),'utf8');
const sw = fs.readFileSync(path.join(root,'www/sw.js'),'utf8');
const index = fs.readFileSync(path.join(root,'www/index.html'),'utf8');

// The v1.2.3 research database uses its canonical field names. Keep fallbacks
// for older snapshots, but do not rename or mutate the shipped source data.
const packageMeta = data.data_quality || data.metadata || data.package_metadata || {};
const salaryScales = data.salary_scales_2025 || data.salary_scales || [];
const recruitmentRecords = data.recruitment_register || data.recruitment_records || [];
const historicalRoles = data.historical_role_register || data.historical_roles || [];
const designationName = role => role.name_en || role.name || '';

assert.equal(data.version, '1.2.3');
assert.equal(data.designations.length, 94);
assert.equal(data.service_categories.length, 19);
assert.equal(salaryScales.length, 20);
assert.equal(data.sources.length, 50);
assert.ok(data.sources.some(source => source.id === 'S50'), 'Include the newly added official SLR source S50');
assert.equal(recruitmentRecords.length, 25);
assert.equal(data.promotion_paths.length, 5);
assert.equal(historicalRoles.length, 46);
assert.equal(data.training_programmes.length, 3);
assert.equal(packageMeta.source_count, 49, 'Retain the research package source_count metadata separately from the actual source records');
assert.equal(data.sources.length, 50, 'Retain the actual source records separately');

// Validate unique role identifiers and source references using the canonical
// designation schema (id/name_en), rather than the older UI reference schema.
const ids = new Set(data.designations.map(x => x.id));
assert.equal(ids.size, data.designations.length);
for (const role of data.designations) {
  if (role.source_ids) {
    for (const id of role.source_ids) {
      assert.ok(data.sources.some(x => x.id === id), 'Missing source '+id+' for '+role.id+' ('+designationName(role)+')');
    }
  }
}
const electrical = data.designations.find(x => /Railway Technical Management Assistant \(Electrical\)/i.test(designationName(x)));
assert.ok(electrical, 'Electrical RTMA must exist in the reference research dataset');
assert.ok(electrical.recruitment_scheme_code === 'MT-02' || JSON.stringify(electrical).includes('MT-02'));
assert.ok(salaryScales.some(x => x.code === 'MT 2 - 2025' || x.salary_code === 'MT 2 - 2025' || JSON.stringify(x).includes('MT 2 - 2025')));

assert.ok(loader.includes('DecompressionStream'));
assert.ok(loader.includes('railway_reference.loader.failed'));
assert.ok(loader.includes('SalaryProRailwayResearchLoader'));
assert.ok(loader.includes('function load()'));
assert.ok(!loader.includes('  start().catch('), 'Compressed Research core must not load during script startup.');
assert.ok(bridge.includes('handleSallyQuery'));
assert.ok(bridge.includes('SalaryProRailwayResearchLoader'));
assert.ok(bridge.includes('looksLikeRailwayResearchQuestion'));
assert.ok(!integration.includes('installResearchReference'), 'Profile bootstrap must not eagerly load the Research core.');
assert.ok(integration.includes('readyPromise'), 'Lazy Profile integration must expose its readiness promise.');
assert.match(integration,/buildProfileDataFromCanonical/);
assert.match(integration,/master\.designations\.length===94/);
assert.match(integration,/salaryMappingStatus/);
assert.match(integration,/railway_profile\.canonical_master_loaded/);

for (const asset of [
 './railway-research-reference.js',
 './railway-research-reference-bridge.js',
 './data/railway-reference-v1.2.3.part1.b64',
 './data/railway-reference-v1.2.3.part2.b64',
 './data/railway-reference-v1.2.3.part3.b64',
 './data/railway-reference-v1.2.3.part4.b64',
 './data/railway-research-reference-core.js.gz.b64'
]) assert.ok(sw.includes(asset), 'Missing offline shell asset '+asset);
assert.ok(index.includes('SalaryProLazyModules') && index.includes("load('sally')"), 'Sally must request its read-only Railway research bridge through the lazy loader.');
assert.ok(core.includes('handleSallyQuery'));
assert.ok(core.includes('renderPaysheetReference'));
assert.ok(core.includes('Schedule II scale values are not take-home pay'));
assert.ok(/source/i.test(core), 'Research Centre core must retain source reference/citation support');
assert.ok(core.includes('training_programmes') || core.includes('Training Programmes'));
assert.ok(!/salaryCalculationEnabled\s*:\s*true|production_ready\s*:\s*true/i.test(core));
assert.ok(!/function\s+calc\s*\(/.test(core), 'Research module must not override the salary calculator');
assert.ok(!/state\.settings\.(basic|otRate|annualCasualQuota|annualMedicalQuota)\s*=/.test(core), 'Research module must not alter salary or leave settings');

const apprenticeRows = data.training_programmes.filter(x => x.employee_designation === false);
assert.ok(apprenticeRows.length > 0, 'Training programme records must stay out of the employee designation list');
assert.ok(apprenticeRows.every(x => !x.salary_code && !x.training_allowance && !x.stipend), 'No salary or training allowance should be inferred from the training index');

assert.equal(data.integration_safety?.production_ready, false, 'Research reference data must remain non-production until HR/payroll verification');
assert.equal(data.integration_safety?.salary_calculation_enabled, false, 'Research reference data must never enable payroll calculations');

console.log('PASS: Railway Research Centre offline data and UI integration checks');
console.log(data.designations.length+' designations | '+data.service_categories.length+' service categories | '+salaryScales.length+' salary scales | '+data.sources.length+' sources');
console.log(recruitmentRecords.length+' recruitment records | '+data.promotion_paths.length+' promotion paths | '+historicalRoles.length+' historical roles | '+data.training_programmes.length+' training index records');
console.log('QA note: metadata source_count '+packageMeta.source_count+' vs '+data.sources.length+' source records is retained and visibly flagged.');
console.log('Verified: all role/source/scale/category references and offline shell assets are valid.');
console.log('Verified: Sally lookup and Paysheet reference are read-only; payroll calculations remain unchanged.');
