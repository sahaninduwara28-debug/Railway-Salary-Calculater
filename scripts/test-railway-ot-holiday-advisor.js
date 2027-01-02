'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const engineSource = fs.readFileSync(path.join(root,'www/railway-ot-holiday-engine.js'),'utf8');
const advisorSource = fs.readFileSync(path.join(root,'www/railway-ot-holiday-advisor.js'),'utf8');
const html = fs.readFileSync(path.join(root,'www/index.html'),'utf8');
const sw = fs.readFileSync(path.join(root,'www/sw.js'),'utf8');
const lazyLoader = fs.readFileSync(path.join(root,'www/salary-pro-lazy-loader.js'),'utf8');
const workflow = fs.readFileSync(path.join(root,'.github/workflows/android-apk.yml'),'utf8');
const lab = fs.readFileSync(path.join(root,'labs/railway-ot-holiday-advisor/index.html'),'utf8');

const context = {window:{}};
vm.createContext(context);
vm.runInContext(engineSource,context);
const api = context.window.SalaryProRailwayOT;
assert.ok(api,'OT engine API exists.');
let passed=0;
function test(name,fn){fn();passed++;process.stdout.write('PASS '+name+'\\n');}

test('30-minute minimum per stretch and 15-minute rounding',()=>{
 const r=api.countDailyOvertime({stretchesMinutes:[15,29,30,44,60],timeLostMinutes:0,fullNormalDutyCompleted:true});
 assert.deepEqual(Array.from(r.excludedStretches),[15,29]);
 assert.deepEqual(Array.from(r.roundedStretchesMinutes),[30,30,60]);
 assert.equal(r.countableMinutes,120);
});
test('full normal duty and one-hour daily aggregate minimum are required',()=>{
 assert.equal(api.countDailyOvertime({stretchesMinutes:[60],timeLostMinutes:0,fullNormalDutyCompleted:false}).countableMinutes,0);
 assert.equal(api.countDailyOvertime({stretchesMinutes:[30],timeLostMinutes:0,fullNormalDutyCompleted:true}).countableMinutes,0);
});
test('late attendance / leave time is set off before final 15-minute rounding',()=>{
 const r=api.countDailyOvertime({stretchesMinutes:[45,60],timeLostMinutes:30,fullNormalDutyCompleted:true});
 assert.equal(r.minutesBeforeOffset,105);
 assert.equal(r.countableMinutes,75);
});
test('weekly roster compares against entered prescribed hours; no generic week is assumed',()=>{
 assert.equal(api.weeklyRosterExcess({actualMinutes:48*60,prescribedMinutes:40*60}).excessMinutes,480);
 assert.equal(api.weeklyRosterExcess({actualMinutes:36*60,prescribedMinutes:40*60}).excessMinutes,0);
});
test('PA 10/2025 paragraph 5.1 factors match the five approved-charge fractions',()=>{
 const expected=[[80,1000],[120,750],[160,600],[200,500],[240,500]];
 for(const [denominator,amount] of expected){
  const r=api.calculateHourlyRate({method:'pa105_51',scheduleIISalary:120000,denominator,confirmed:true});
  assert.ok(Math.abs(r.hourlyRate-amount)<1e-9,'1/'+denominator);
  assert.equal(r.deferred,true);
 }
 assert.throws(()=>api.calculateHourlyRate({method:'pa105_51',scheduleIISalary:120000,denominator:80,confirmed:false}));
});
test('PA 10/2025 paragraph 5.4 is 1/240 of consolidated monthly salary excluding COLA',()=>{
 const r=api.calculateHourlyRate({method:'pa105_54',consolidatedMonthlySalary:120000,confirmed:true});
 assert.equal(r.hourlyRate,500);
 assert.throws(()=>api.calculateHourlyRate({method:'pa105_54',consolidatedMonthlySalary:120000,confirmed:false}));
 assert.match(r.warning,/last salary/i);
});
test('transitional method requires last approved hourly amount and written confirmation',()=>{
 assert.equal(api.calculateHourlyRate({method:'transitional_last_rate',lastApprovedHourlyRate:375,confirmed:true}).hourlyRate,375);
 assert.throws(()=>api.calculateHourlyRate({method:'transitional_last_rate',lastApprovedHourlyRate:375,confirmed:false}));
});
test('OT amount requires eligibility, a specific order, work outside normal hours and urgent special work',()=>{
 const base={employeeEligible:true,specificallyOrdered:true,outsideNormalHours:true,urgentSpecialWork:true,
  method:'pa105_54',consolidatedMonthlySalary:120000,confirmed:true,countableHours:2,monthlyHoursBefore:0};
 assert.equal(api.estimateOvertime(base).estimatedAmount,1000);
 for(const key of ['employeeEligible','specificallyOrdered','outsideNormalHours','urgentSpecialWork']){
  assert.throws(()=>api.estimateOvertime({...base,[key]:false}));
 }
});
test('stand-by is half the confirmed normal rate and monthly 20-hour limit warns',()=>{
 const r=api.estimateOvertime({employeeEligible:true,specificallyOrdered:true,outsideNormalHours:true,urgentSpecialWork:true,
  method:'pa105_54',consolidatedMonthlySalary:120000,confirmed:true,countableHours:2,monthlyHoursBefore:19,standby:true});
 assert.equal(r.appliedHourlyRate,250);
 assert.equal(r.estimatedAmount,500);
 assert.equal(r.exceedsTwentyHourLimit,true);
 assert.match(r.limitWarning,/Secretary/i);
});
test('Public Holiday required work separates monthly-paid and daily-paid rules',()=>{
 assert.equal(api.holidayGuidance({dayType:'public_holiday',payBasis:'monthly',serviceConditions:'required'}).code,'MONTHLY_REQUIRED');
 assert.equal(api.holidayGuidance({dayType:'public_holiday',payBasis:'daily',serviceConditions:'required',adjacentAttendance:'yes',absentBothSides:false}).code,'DAILY_REQUIRED_PAY');
 assert.equal(api.holidayGuidance({dayType:'public_holiday',payBasis:'daily',serviceConditions:'required',adjacentAttendance:'yes',absentBothSides:true}).code,'DAILY_NOT_ELIGIBLE');
});
test('not-required daily-paid options and monthly-paid lieu/day-pay choices are distinct',()=>{
 assert.equal(api.holidayGuidance({dayType:'public_holiday',payBasis:'daily',serviceConditions:'not_required',dailyChoice:'lieu'}).code,'DAILY_LIEU');
 assert.equal(api.holidayGuidance({dayType:'public_holiday',payBasis:'daily',serviceConditions:'not_required',dailyChoice:'pay'}).code,'DAILY_EXTRA_PAY');
 assert.equal(api.holidayGuidance({dayType:'public_holiday',payBasis:'monthly',serviceConditions:'not_required',staffFieldOrOTIneligible:true}).code,'MONTHLY_LIEU_ONLY');
 const pay=api.holidayGuidance({dayType:'public_holiday',payBasis:'monthly',serviceConditions:'not_required',staffFieldOrOTIneligible:false,monthlyChoice:'pay',consolidatedMonthlySalary:120000});
 assert.equal(pay.additionalDayPay,4000);
});
test('weekly off-day, roster, part-time and Saturday scopes are handled separately',()=>{
 assert.equal(api.holidayGuidance({dayType:'public_holiday',publicHolidayAlsoWeeklyOff:true}).code,'WEEKLY_OFF');
 assert.equal(api.holidayGuidance({dayType:'public_holiday',rosterRelief:true}).code,'ROSTER_RELIEF_SCOPE');
 assert.equal(api.holidayGuidance({dayType:'public_holiday',partTime:true}).code,'PART_TIME_SCOPE');
 assert.equal(api.holidayGuidance({dayType:'saturday'}).code,'SATURDAY_SCOPE');
});
test('Section 10 requires staff/technical role, not OT eligible, 8 hours, programme and approvals',()=>{
 const base={dayType:'public_holiday',staffOrTechnicalOfficer:true,notEligibleForOT:true,programType:'priority_continuous',
 programmeMonths:3,hoursWorked:8,daysThisMonth:2,headOfDepartmentApproval:true,consolidatedMonthlySalary:120000};
 const r=api.section10HolidayReference(base);
 assert.equal(r.eligible,true);
 assert.equal(r.nominalOneTwentieth,6000);
 assert.equal(r.revisedTwoThirds,4000);
 assert.match(r.paymentStatus,/deferred/i);
 assert.equal(api.section10Eligibility({...base,hoursWorked:7.5}).eligible,false);
 assert.equal(api.section10Eligibility({...base,programmeMonths:2}).eligible,false);
 assert.equal(api.section10Eligibility({...base,daysThisMonth:3,headOfDepartmentApproval:false,secretaryApproval:false}).eligible,false);
 assert.equal(api.section10Eligibility({...base,daysThisMonth:3,secretaryApproval:true}).eligible,true);
});
test('advisor module never writes into Salary Pro payroll or saved records',()=>{
 assert.doesNotMatch(engineSource,/state\.settings|function\s+calc\s*\(|salaryCalculationEnabled\s*=|otLedger\s*=/);
 assert.doesNotMatch(advisorSource,/persist\(|persistAndConfirm|savePaysheet|state\.otLedger|state\.settings/);
});
test('Android app, offline cache, standalone lab and CI regression tests are connected',()=>{
 assert.match(html,/id="railwayOTAdvisor"/);
 assert.match(html,/OT & Holiday Pay Advisor/);
 assert.ok(!html.includes('<script src="./railway-ot-holiday-engine.js"></script>'));
 assert.ok(!html.includes('<script src="./railway-ot-holiday-advisor.js"></script>'));
 assert.ok(lazyLoader.includes("railwayOTEngine:'./railway-ot-holiday-engine.js'"));
 assert.ok(lazyLoader.includes("railwayOTAdvisor:'./railway-ot-holiday-advisor.js'"));
 assert.ok(lazyLoader.includes("if(id==='railwayOTAdvisor')return load('railwayOTAdvisor')"));
 assert.match(sw,/railway-ot-holiday-engine\.js/);
 assert.match(sw,/railway-ot-holiday-advisor\.js/);
 assert.match(sw,/CACHE_NAME\s*=\s*'salary-pro-v3-6-shell-\d+/);
 assert.match(sw,/\.\/tailwind\.css/);
 assert.match(lab,/Standalone Phase 3 QA Lab/);
 assert.match(workflow,/test-railway-ot-holiday-advisor\.js/);
 assert.match(workflow,/test-lab01-duty-roster\.js/);
});
process.stdout.write('\\n'+passed+' Railway OT & Holiday Pay regression groups passed.\\n');
