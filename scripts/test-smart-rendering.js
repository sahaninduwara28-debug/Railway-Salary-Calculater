'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.resolve(__dirname,'..');
const engineSource=fs.readFileSync(path.join(root,'www','salary-pro-smart-render.js'),'utf8');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const sw=fs.readFileSync(path.join(root,'www','sw.js'),'utf8');
const workflow=fs.readFileSync(path.join(root,'.github','workflows','android-apk.yml'),'utf8');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const window={};
const context={window,globalThis:window,Object,Array,String,Number};
vm.createContext(context);
vm.runInContext(engineSource,context,{filename:'salary-pro-smart-render.js'});
const engine=window.SalaryProSmartRender;
assert.ok(engine,'Smart Rendering API must be exposed.');
assert.equal(engine.version,'1.0.0');
assert.equal(engine.getActiveTab(),'dashboard');
assert.equal(engine.isDirty('dashboard'),true,'All views must start dirty for first-use rendering.');
assert.equal(engine.isDirty('paysheet'),true);
assert.equal(engine.setActiveTab('entries'),true);
assert.equal(engine.getActiveTab(),'entries');
assert.equal(engine.setActiveTab('not-a-view'),false,'Unknown screens must not become active.');
assert.equal(engine.getActiveTab(),'entries');
assert.equal(engine.markRendered('entries'),true);
assert.equal(engine.isDirty('entries'),false);
assert.equal(engine.snapshot().renderCounts.entries,1);
engine.invalidateData();
for(const id of ['dashboard','entries','history','paysheet'])assert.equal(engine.isDirty(id),true,'Data changes must invalidate '+id);
assert.equal(engine.isDirty('settings'),true,'Data invalidation must not alter settings state.');
engine.markRendered('settings');
engine.invalidateData();
assert.equal(engine.isDirty('settings'),false,'Unrelated data changes must not force a settings rebuild.');
engine.invalidateAll();
for(const id of engine.viewIds)assert.equal(engine.isDirty(id),true,'Full restore invalidation must include '+id);
engine.markDirty('dashboard','paysheet');
engine.markRendered('dashboard');
assert.equal(engine.isDirty('dashboard'),false);
assert.equal(engine.isDirty('paysheet'),true);
assert.ok(Object.isFrozen(engine),'The public engine API must be immutable.');

assert.ok(html.includes('<script src="./salary-pro-smart-render.js"></script>'),
  'Smart rendering must load before the main inline application script.');
assert.match(html,/function renderCore\(c=calc\(\),mode='all'\)/,
  'Core rendering must support targeted dashboard, entries and history views.');
assert.ok(html.includes("renderCore(currentCalculation,'dashboard')"),'Dashboard updates must stay scoped to dashboard targets.');
assert.ok(html.includes("renderCore(null,'entries')"),'Calendar and entry list must render without calculating salary.');
assert.ok(html.includes("renderCore(null,'history')"),'Salary history must render without rebuilding the dashboard.');
assert.ok(html.includes('window.SalaryProSmartRender?.invalidateData?.()'),
  'Data changes must invalidate dependent screens for lazy refresh.');
const languageToggleStart=html.indexOf('function toggleLang(){');
const languageToggleEnd=html.indexOf('\n}',languageToggleStart);
assert.ok(languageToggleStart>=0&&languageToggleEnd>languageToggleStart,'Language toggle must remain present.');
const languageToggle=html.slice(languageToggleStart,languageToggleEnd);
assert.ok(languageToggle.includes('applyLanguage();')&&!languageToggle.includes('invalidateAll')&&!languageToggle.includes('renderActiveTab('),
  'Changing language must translate visible content without rebuilding forms that may contain unsaved edits.');
assert.ok(html.includes("renderPaysheets();\n   if(lang==='si')applyLanguage(document.getElementById('paysheet'));")&&html.includes("buildSettings();\n   if(lang==='si')applyLanguage(document.getElementById('settings'));"),
  'Lazy Paysheet and Settings views must translate only their generated content when first rendered in Sinhala.');
assert.ok(html.includes('renderActiveTab(window.SalaryProSmartRender?.getActiveTab?.())'),
  'Only the active dirty view may refresh after a data change.');
assert.ok(html.includes("engine.markRendered(id)"),'A successful view render must clear its dirty flag.');
assert.ok(html.includes("engine.markDirty(id)"),'A failed view render must remain dirty for safe retry.');
const tabStart=html.indexOf('function tab(id,btn){');
const tabBody=html.slice(tabStart,html.indexOf('function openSettingsPage',tabStart));
assert.ok(tabBody.includes("document.getElementById(previousId)?.classList.add('hidden')"),
  'Navigation should hide only the previous active page.');
assert.ok(!tabBody.includes("if(id==='profile')loadProfile();if(id==='paysheet')renderPaysheets();"),
  'Profile and Paysheet must not be rendered before navigation changes the visible page.');
assert.ok(tabBody.includes('renderActiveTab(id)'),'Navigation must refresh the requested view only when it is dirty.');
const startup=html.slice(html.indexOf('async function completeAppStartup(){'),html.indexOf('async function startApp(){'));
assert.ok(!startup.includes('buildSettings();loadProfile();'),'Hidden Settings and Profile screens must not be eagerly built at startup.');
assert.ok(!startup.includes('renderPaysheets();'),'Hidden Paysheet comparisons must be deferred until the Paysheet screen is opened.');
assert.ok(startup.includes('window.SalaryProSmartRender?.invalidateAll?.()'),'Startup must mark lazily rendered screens as stale.');

for(const id of ['dashboard','entries','history','sally','paysheet','profile','settings','syncCenter'])
 assert.ok(html.includes('<section id="'+id+'"'),'Existing feature screen must remain: '+id);
for(const target of ['net','otTotal','otHint','incentive','leaveCount','breakdown','dashEntries','allEntries','historyRows','salaryChart','otLedgerRows','annualLeaveSummary','attendanceCalendar','paysheetRows','profilePreview'])
 assert.ok(html.includes('id="'+target+'"'),'Existing render target must remain: '+target);
for(const fn of ['calc','renderCore','renderSmartInsights','renderChart','renderOTLedger','renderAttendanceCalendar','renderHistory','renderPaysheets','loadProfile','buildSettings'])
 assert.ok(html.includes('function '+fn+'(')||html.includes('async function '+fn+'('),'Existing rendering function must remain: '+fn);
assert.ok(html.includes("'renderActiveTab'"),'Active-view rendering duration must be included in performance diagnostics.');
assert.ok(sw.includes("'./salary-pro-smart-render.js'"),'Smart Rendering engine must be cached in the offline shell.');
assert.match(sw,/salary-pro-v3-6-shell-69-build-1515-phase2d-incremental-language/,'The service worker shell cache must be versioned for the new engine.');
const phase2bHeadCondition="github.head_ref == 'perf/build-1480-phase2b-smart-rendering'";
const requiredE5Steps=[
 'Download and verify pinned Sally E5 assets for the offline Android APK',
 'Verify bundled Sally E5 asset sizes and SHA-256 checksums',
 'Build local Sally multilingual E5 runtime bundle',
 'Test actual Sinhala and English E5 q8 model inference',
 'Test Sally E5 download progress and cache diagnostics',
 'Test Sally E5 resumable download, timeout and integrity checks',
 'Test Sally E5 WASM alias, bundled asset loading and late-progress error guard',
 'Test Sally E5 Worker protocol and serial request queue',
 'Test Sally automatic offline startup and chat fallback usability',
 'Verify APK contains the full Sally E5 offline model'
];
const workflowLines=workflow.split(/\r?\n/);
for(const stepName of requiredE5Steps){
 const index=workflowLines.findIndex(line=>line.includes('- name: '+stepName));
 assert.ok(index>=0,'The Android workflow must retain the Sally E5 step: '+stepName);
 const condition=workflowLines[index+1]||'';
 assert.ok(condition.trim().startsWith('if:')&&condition.includes(phase2bHeadCondition),
  'The Phase 2B branch must run the Sally E5 step: '+stepName);
}
assert.equal(pkg.scripts['test:smart-rendering'],'node scripts/test-smart-rendering.js');
console.log('PASS Smart Rendering dirty-state lifecycle');
console.log('PASS view-specific lazy rendering and cache invalidation');
console.log('PASS previous-page-only navigation and deferred Profile/Paysheet render');
console.log('PASS existing salary, OT, leave, attendance and feature render targets retained');
console.log('PASS offline shell cache and CI test entry');
