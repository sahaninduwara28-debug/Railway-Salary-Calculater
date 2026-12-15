'use strict';
const fs = require('node:fs');
const path = require('node:path');
const file = process.argv[2] || path.join(__dirname, '..', 'railway_profile_reference_v1.json');
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const assert = (condition, message) => { if (!condition) throw new Error(message); };

assert(data.v === '1.0.0', 'Unexpected reference data version');
assert(Array.isArray(data.roles) && data.roles.length === 91, 'Expected 91 designation records');
assert(Array.isArray(data.departments) && data.departments.length === 8, 'Expected 8 confirmed sub-departments');
assert(Array.isArray(data.units) && data.units.length === 7, 'Expected 7 units');
assert(Array.isArray(data.categories) && data.categories.length === 19, 'Expected 19 service-category labels');
assert(Array.isArray(data.grades) && data.grades.length >= 6, 'Grade suggestions missing');

const ids = new Set();
for (const role of data.roles) {
  assert(role && typeof role.i === 'string' && role.i.trim(), 'Designation ID missing');
  assert(!ids.has(role.i), 'Duplicate designation ID: ' + role.i);
  ids.add(role.i);
  assert(typeof role.n === 'string' && role.n.trim(), 'Designation name missing for ' + role.i);
  assert(Array.isArray(role.g), 'Grade list missing for ' + role.i);
  assert(role.c === null || data.categories.includes(role.c), 'Unlisted category for ' + role.i);
  assert(!Object.hasOwn(role, 'salaryCode'), 'Salary mapping must not be in profile reference: ' + role.i);
}

const basicTechnicians = data.roles.filter((role) => role.n.startsWith('Basic Technician ('));
assert(basicTechnicians.length === 9, 'Expected 9 Basic Technician specialties');
assert(basicTechnicians.every((role) => role.s === 'MT-01'), 'Basic Technician MT-01 scheme mapping changed');
const driverAssistant = data.roles.find((role) => role.n === 'Railway Engine Driver Assistant');
assert(driverAssistant && driverAssistant.s === null, 'Driver Assistant must not inherit Basic Technician MT-01 scheme');
const security = data.roles.find((role) => role.n === 'Railway Security Service – Male/Female');
assert(security && security.g.includes('Grade III'), 'Railway Security Grade III entry missing');

console.log(JSON.stringify({
  result: 'PASS',
  version: data.v,
  designationCount: data.roles.length,
  serviceCategoryCount: data.categories.length,
  departmentCount: data.departments.length,
  unitCount: data.units.length,
  salaryCalculationRulesIncluded: false
}, null, 2));
