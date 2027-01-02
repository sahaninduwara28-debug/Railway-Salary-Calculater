'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const zlib=require('node:zlib');

const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const html=read('www/index.html');
const nav=read('www/app-navigation.js');
const lazyLoader=read('www/salary-pro-lazy-loader.js');
const pagesLoader=read('www/railway-roadmap-pages.js');
const pagesHtml=read('www/railway-roadmap-pages.html');
const plannerSource=read('www/railway-roadmap-engine.js');
const roadmapApp=read('www/railway-roadmap-app.js');
const calendar=read('www/railway-holiday-calendar.js');
const calendarData=JSON.parse(read('www/data/railway-holidays-2027.json'));
const careerData=JSON.parse(zlib.gunzipSync(Buffer.from(read('www/data/railway-career-reference-v1.2.3.gz.b64').trim(),'base64')).toString('utf8'));
const sw=read('www/sw.js');
const workflow=read('.github/workflows/android-apk.yml');
const pkg=JSON.parse(read('package.json'));
const dutyEngine=read('www/lab01-duty-roster-engine.js');
const dutyApp=read('www/lab01-duty-roster-app.js');

const context={window:{},Date,Math,Number,String,JSON,Error};
vm.createContext(context);
vm.runInContext(plannerSource,context);
const api=context.window.SalaryProRoadmapEngine;
assert.ok(api,'Roadmap planner engine must be available.');
let passed=0;
function test(name,fn){fn();passed++;process.stdout.write('PASS '+name+'\n');}

test('inclusive arrears month count handles year transition',()=>{
 assert.equal(api.countMonthsInclusive('2026-12','2027-02'),3);
 assert.throws(()=>api.countMonthsInclusive('2027-03','2027-01'));
});
test('leave preview uses saved Casual and Medical attendance only before planned start date',()=>{
 const entries=[
  {date:'2027-01-02',type:'cas'},
  {date:'2027-01-03',type:'half'},
  {date:'2027-01-04',type:'med'},
  {date:'2027-01-10',type:'cas'}
 ];
 const r=api.previewLeave({leaveType:'casual',startDate:'2027-01-10',endDate:'2027-01-11',chargeableDays:1},entries,{annualCasualQuota:21,annualMedicalQuota:24});
 assert.equal(r.casualUsedBefore,1.5);
 assert.equal(r.remainingBefore,19.5);
 assert.equal(r.remainingAfter,18.5);
});
test('Leave Planner refuses invalid dates, unsupported leave types and fractional thirds',()=>{
 assert.throws(()=>api.previewLeave({leaveType:'casual',startDate:'2027-02-30',endDate:'2027-03-01',chargeableDays:1},[],{}));
 assert.throws(()=>api.previewLeave({leaveType:'other',startDate:'2027-01-01',endDate:'2027-01-01',chargeableDays:1},[],{}));
 assert.throws(()=>api.previewLeave({leaveType:'casual',startDate:'2027-01-01',endDate:'2027-01-01',chargeableDays:0.33},[],{}));
});
test('Vacation and Lieu balances are never assumed unless entered manually',()=>{
 const a=api.previewLeave({leaveType:'vacation',startDate:'2027-01-01',endDate:'2027-01-01',chargeableDays:1},[],{});
 const b=api.previewLeave({leaveType:'lieu',startDate:'2027-01-01',endDate:'2027-01-01',chargeableDays:1,manualBalance:4},[],{});
 assert.equal(a.remainingBefore,null);
 assert.equal(b.remainingBefore,4);
 assert.equal(b.remainingAfter,3);
});
test('arrears preview estimates simple full-month difference and does not apply payroll deductions',()=>{
 const r=api.estimateArrears({oldBasic:47834,newBasic:50630,effectiveMonth:'2027-01',arrearsThroughMonth:'2027-03',alreadyPaid:1000});
 assert.equal(r.months,3);
 assert.equal(r.monthlyDifference,2796);
 assert.equal(r.grossDifference,8388);
 assert.equal(r.estimatedOutstanding,7388);
 assert.equal(r.estimateOnly,true);
 assert.match(r.note,/does not model/i);
});
test('arrears planner rejects downward/invalid or reversed periods',()=>{
 assert.throws(()=>api.estimateArrears({oldBasic:100,newBasic:90,effectiveMonth:'2027-01',arrearsThroughMonth:'2027-02'}));
 assert.throws(()=>api.estimateArrears({oldBasic:100,newBasic:110,effectiveMonth:'2027-03',arrearsThroughMonth:'2027-01'}));
 assert.throws(()=>api.estimateArrears({oldBasic:-1,newBasic:110,effectiveMonth:'2027-01',arrearsThroughMonth:'2027-02'}));
});
test('career milestone validation requires valid dates and a known event type',()=>{
 assert.equal(api.validateCareerEvent({date:'2027-01-01',title:'Appointment to Grade III',type:'appointment'}),true);
 assert.throws(()=>api.validateCareerEvent({date:'2027-02-30',title:'Appointment',type:'appointment'}));
 assert.throws(()=>api.validateCareerEvent({date:'2027-01-01',title:'',type:'appointment'}));
 assert.throws(()=>api.validateCareerEvent({date:'2027-01-01',title:'Other',type:'invented'}));
});
test('2027 holiday pack contains verified Gazette metadata and 25 unique dates',()=>{
 assert.equal(calendarData.schema,'salary-pro-sri-lanka-holidays/v1');
 assert.equal(calendarData.year,2027);
 assert.equal(calendarData.gazette.number,'2493/05');
 assert.equal(calendarData.gazette.date,'2026-06-16');
 assert.equal(calendarData.holidays.length,25);
 const dates=calendarData.holidays.map(x=>x.date);
 assert.equal(new Set(dates).size,dates.length);
 assert.ok(calendarData.holidays.some(x=>x.date==='2027-05-19'&&x.poya&&x.bank&&x.public));
 assert.ok(calendarData.holidays.some(x=>x.date==='2027-12-25'&&x.mercantile&&x.bank&&x.public));
});
test('2027 holiday module is offline-pack driven and exports an ICS calendar',()=>{
 assert.match(calendar,/data\/railway-holidays-2027\.json/);
 assert.match(calendar,/text\/calendar/);
 assert.match(calendar,/holidayCalendarFilter/);
 assert.match(calendar,/subject to variation/i);
});
test('Career Hub exposes historical roles and 2024 staffing from the canonical database',()=>{
 assert.match(roadmapApp,/SalaryProRailwaySalaryTools/);
 assert.match(roadmapApp,/historical_role_register/);
 assert.match(roadmapApp,/staffing_snapshot_2024_12_31/);
 assert.match(roadmapApp,/Historical evidence/);
 assert.match(roadmapApp,/Historical headcount/);
 assert.match(pagesHtml,/value=\"historical\"/);
 assert.match(pagesHtml,/value=\"staffing\"/);
});

test('Career Research package preserves partial/pending statuses and no payroll authority',()=>{
 assert.equal(careerData.version,'1.2.3');
 assert.equal(careerData.production_ready,false);
 assert.equal(careerData.salary_calculation_enabled,false);
 assert.equal(careerData.promotion_paths.length,5);
 assert.equal(careerData.recruitment_register.length,25);
 assert.equal(careerData.training_programmes.length,3);
 assert.ok(careerData.known_gaps.length>=10);
 assert.ok(careerData.promotion_paths.some(x=>/pending/i.test(x.status)));
});
test('Career app loads compressed research package and saves personal history into app state',()=>{
 assert.match(roadmapApp,/railway-career-reference-v1\.2\.3\.gz\.b64/);
 assert.match(roadmapApp,/SalaryProRoadmapApp/);
 assert.match(roadmapApp,/saveField\('careerHistory'/);
 assert.match(roadmapApp,/saveField\('leavePlans'/);
 assert.match(roadmapApp,/saveField\('salaryArrearsScenarios'/);
 assert.match(roadmapApp,/persistAndConfirm/);
});
test('Universal Back navigation wraps every secondary tab and handles nested Settings pages',()=>{
 assert.match(nav,/const ROOT=new Set\(\['dashboard','entries','history','sally','more'\]\)/);
 assert.match(nav,/ensureToolbar\(section\)/);
 assert.match(nav,/global\.appNavigateBack/);
 assert.match(nav,/closeSettingsPage/);
 assert.match(nav,/Back/);
 assert.match(nav,/appNavigateBack/);
 assert.match(nav,/salarypro:roadmap-pages-ready/);
 assert.match(pagesLoader,/salarypro:roadmap-pages-ready/);
 assert.match(roadmapApp,/salarypro:roadmap-pages-ready/);
});
test('all four roadmap pages, More cards and required scripts are connected',()=>{
 for(const id of ['publicHolidayCalendar','leavePlanner','salaryArrears','careerHub'])assert.ok(pagesHtml.includes('id="'+id+'"'));
 for(const id of ['publicHolidayCalendar','leavePlanner','salaryArrears','careerHub'])assert.ok(pagesLoader.includes(id));
 assert.ok(!html.includes('<script src="./railway-roadmap-pages.js"></script>'));
 assert.ok(!html.includes('<script src="./railway-holiday-calendar.js"></script>'));
 assert.ok(lazyLoader.includes("roadmapPages:'./railway-roadmap-pages.js'"));
 assert.ok(lazyLoader.includes("holidayCalendar:'./railway-holiday-calendar.js'"));
 assert.ok(lazyLoader.includes("if(id==='publicHolidayCalendar')return schedule('holidayCalendar',0)"));
 assert.match(html,/railway-roadmap-engine\.js/);
 assert.match(html,/railway-roadmap-app\.js/);
 assert.match(html,/app-navigation\.js/);
 assert.match(workflow,/test-navigation-and-roadmap\.js/);
});
test('Duty Roster now defaults date, filters monthly totals and uses protected app storage',()=>{
 assert.match(dutyEngine,/state\.lab01DutyRecords/);
 assert.match(dutyEngine,/persistAndConfirm/);
 assert.match(dutyEngine,/migrateLegacy/);
 assert.match(dutyEngine,/validateImportRecords/);
 assert.match(dutyApp,/lab01MonthFilter/);
 assert.match(dutyApp,/localDate\(\)/);
 assert.match(dutyApp,/salarypro:state-ready/);
 assert.match(html,/lab01MonthFilter/);
});
test('offline app shell and version metadata are advanced consistently',()=>{
 assert.equal(pkg.version,'3.6.52');
 assert.match(html,/application-version" content="3\.6\.52"/);
 assert.match(sw,/CACHE_NAME\s*=\s*'salary-pro-v3-6-shell-\d+/);
 assert.match(sw,/\.\/tailwind\.css/);
  assert.match(sw,/\.\/i18n\.js/);
 for(const asset of ['app-navigation.js','railway-roadmap-pages.js','railway-roadmap-pages.html','railway-holiday-calendar.js','railway-roadmap-engine.js','railway-roadmap-app.js','railway-career-reference-v1.2.3.gz.b64','railway-holidays-2027.json'])assert.ok(sw.includes(asset),asset+' must be pre-cached');
});
process.stdout.write('\n'+passed+' navigation/roadmap regression groups passed.\n');
