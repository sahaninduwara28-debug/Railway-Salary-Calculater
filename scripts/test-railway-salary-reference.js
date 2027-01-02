'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const dataDir = path.join(root, 'www/data');
const encoded = [1,2,3,4].map(n =>
  fs.readFileSync(path.join(dataDir, 'railway-reference-v1.2.3.part'+n+'.b64'), 'utf8').trim()
).join('');
const data = JSON.parse(zlib.gunzipSync(Buffer.from(encoded, 'base64')).toString('utf8'));
const moduleSource = fs.readFileSync(path.join(root, 'www/railway-salary-reference.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'www/sw.js'), 'utf8');
const lazy = fs.readFileSync(path.join(root, 'www/salary-pro-lazy-loader.js'), 'utf8');

assert.equal(data.version, '1.2.3');
assert.equal(data.salary_scales_2025.length, 20);
assert.equal(data.designations.length, 94);
assert.equal(data.integration_safety.production_ready, false);
assert.equal(data.integration_safety.salary_calculation_enabled, false);

const role = id => data.designations.find(item => item.id === id);
assert.equal(role('POST-RTMA-ELEC').salary_code, 'MT 2 - 2025');
assert.equal(role('POST-RTMA-ELEC').salary_mapping_status, 'direct');
assert.equal(role('POST-RTMA-ELEC').recruitment_scheme_code.startsWith('MT-02'), true);
assert.equal(role('POST-RP-SERGEANT').salary_code, null);
assert.deepEqual(role('POST-RP-SERGEANT').candidate_salary_codes, ['RS 2 - 2025']);
assert.equal(role('POST-RP-SERGEANT').salary_mapping_status, 'pending');
assert.equal(role('POST-DI-TRANS-COMM').salary_code, 'MN 7 - 2025');
assert.equal(role('POST-DI-TRANS-COMM').salary_mapping_status, 'category_crosswalk');

const sandbox = { window: {}, document: { readyState: 'complete' } };
vm.createContext(sandbox);
vm.runInContext(moduleSource, sandbox);
const api = sandbox.window.SalaryProRailwaySalaryTools;
assert.ok(api, 'Salary reference module must expose its read-only API.');

const sampleSheet = {
  month: '2026-12',
  values: { basic: 50630, cola: 15000, inc: 3000, ot: 5000, bata: 700, epf: 4050, ded: 1000, net: 100000 }
};
const sampleCalc = {
  base: 50630, cola: 15000, inc: 3000, otPay: 5000, bataPay: 700,
  epf: 4050, configuredDeductions: 500, advance: 200, leaveCut: 300, net: 100000
};
const audit = api.buildPaysheetAudit(sampleSheet, sampleCalc);
assert.equal(audit.comparableRows, 8);
assert.equal(audit.flaggedRows, 0);
assert.equal(audit.missingFields, 0);
assert.equal(audit.rows.find(row => row.key === 'ded').expected, 1000);
assert.equal(api.mappingLabel(role('POST-RP-SERGEANT')).startsWith('Pending'), true);
assert.equal(api.mappingLabel(role('POST-DI-TRANS-COMM')).startsWith('Category crosswalk'), true);
const matchingRole = role('POST-RTMA-ELEC');
assert.equal(api.matchProfileDesignation(data, {
  railwayDesignationId: 'PROFILE-ROLE-ID-DIFFERENT',
  railwayDesignationName: matchingRole.name_en
}).id, matchingRole.id, 'Profile designation name should bridge different master-data IDs');
assert.equal(api.matchProfileDesignation(data, {
  railwayDesignationId: matchingRole.id,
  railwayDesignationName: 'unrelated text'
}).id, matchingRole.id, 'Stable Research Database ID must take priority');
assert.equal(api.matchProfileDesignation(data, {
  railwayDesignationId: 'NO-MATCH',
  railwayDesignationName: 'Unrelated non-Railway title'
}), null, 'Do not fuzzy-match an unrelated title');

assert.equal(api.getScale(data, 'MT 2 - 2025').step_1_paid_amount_2027_01_01_rs, 50630);
assert.equal(api.getScale(data, 'RS 2 - 2025').code, 'RS 2 - 2025');

assert.match(moduleSource, /DecompressionStream/);
assert.match(moduleSource, /cache:\s*'no-store'/);
assert.match(moduleSource, /salary_calculation_enabled/);
assert.match(moduleSource, /read-only comparison/i);
assert.match(moduleSource, /candidate comparator/i);
assert.match(html, /railwaySalaryTools/);
assert.match(html, /Salary Scale Finder/);
assert.match(html, /Paysheet Audit/);
assert.ok(!html.includes('<script src="./railway-salary-reference.js"></script>'), 'Salary Reference must not execute during startup.');
assert.ok(html.includes("SalaryProLazyModules.open('railwaySalaryReference'") && lazy.includes("railwaySalaryReference:'./railway-salary-reference.js'"), 'Salary Reference must be loaded via its first-use lazy route.');
assert.match(sw, /railway-salary-reference\.js/);
assert.match(sw, /railway-reference-v1\.2\.3\.part4\.b64/);
console.log('PASS: canonical salary-scale data and mapping safety checks');
console.log('PASS: direct, category-crosswalk and pending mappings remain distinct');
console.log('PASS: paysheet audit uses the existing app calculation as a read-only comparison');
console.log('PASS: Schedule III Grade III Step 1 date-specific values remain labelled correctly');
console.log('PASS: offline app shell includes the Railway Salary Reference module and data pack');
