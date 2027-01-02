'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const perf=fs.readFileSync(path.join(root,'www','salary-pro-performance.js'),'utf8');
const sw=fs.readFileSync(path.join(root,'www','sw.js'),'utf8');
const workflow=fs.readFileSync(path.join(root,'.github','workflows','android-apk.yml'),'utf8');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));

assert.ok(html.includes('html{scroll-behavior:auto}'),'Global smooth scrolling must not animate every navigation transition.');
assert.ok(!html.includes("behavior:'smooth'"),'Programmatic screen navigation must not schedule smooth-scroll animations.');
const tabStart=html.indexOf('function tab(id,btn){');
const tabEnd=html.indexOf('\nfunction openSettingsPage',tabStart);
assert.ok(tabStart>=0&&tabEnd>tabStart,'Main navigation function must exist.');
const tab=html.slice(tabStart,tabEnd);
assert.ok(tab.includes('if(changedView){')&&tab.includes('salaryProNextFrame(()=>{')&&tab.includes('window.scrollTo?.(0,0)'),
  'Main navigation must defer scroll reset to a frame and only when changing screens.');
assert.ok(!tab.includes('behavior:'),'Main navigation must not request animated scrolling.');
const settingsStart=html.indexOf('function openSettingsPage(');
const settingsEnd=html.indexOf('\nfunction closeSettingsPage',settingsStart);
const settings=html.slice(settingsStart,settingsEnd);
assert.ok(settings.includes('if(window.scrollY>0)window.scrollTo?.(0,0)'),
  'Settings subpage navigation must reset scroll instantly.');

for(const id of ['dashboard','entries','history','sally','more'])
 assert.ok(html.includes('data-tab="'+id+'" data-action="nav-'+id+'"'),
  'Bottom navigation must expose a stable content-free action label for '+id+'.');

assert.ok(html.includes('<canvas id="salaryChart" width="320" height="245" style="display:block;width:100%;height:245px"></canvas>'),
  'Salary chart height must be reserved before first paint to prevent intrinsic-size layout shift.');
const chartStart=html.indexOf('function renderChart(currentCalc=null){');
const chartEnd=html.indexOf('\nfunction tab(id,btn){',chartStart);
assert.ok(chartStart>=0&&chartEnd>chartStart,'Chart renderer must remain available.');
const chart=html.slice(chartStart,chartEnd);
assert.ok(html.includes('const salaryChartRenderCache=new WeakMap();'),'Chart redraw cache must be in-memory and weakly keyed by its canvas.');
assert.ok(chart.includes('salaryChartRenderCache.get(canvas)===signature')&&chart.includes('salaryChartRenderCache.set(canvas,signature)'),
  'Chart renderer must skip unchanged data/theme/size signatures.');
assert.ok(chart.includes('const pixelWidth=Math.round(width*dpr),pixelHeight=Math.round(height*dpr)'),
  'Chart redraw cache must account for pixel density.');
assert.ok(chart.includes("getPropertyValue('--muted')")&&chart.includes("getPropertyValue('--accent')"),
  'Chart cache key must incorporate current theme colours.');
assert.ok(chart.includes("const dataKey=hist.map(item=>item[0]+':'+Number(item[1]||0)).join(',');"),
  'Chart cache key must incorporate the current historical series.');
const themeStart=html.indexOf('function toggleTheme(){');
const themeEnd=html.indexOf('\n}',themeStart);
const theme=html.slice(themeStart,themeEnd);
assert.ok(theme.includes("salaryProThemeChartPending=true")&&theme.includes('refreshPendingThemeChart()')&&
  html.includes("window.SalaryProPerformance?.record?.('theme.chart_refresh'"),
  'Theme changes must schedule a targeted dashboard chart refresh without rebuilding all dashboard panels.');
assert.ok(!theme.includes("markDirty?.('dashboard')")&&!theme.includes("renderActiveTab('dashboard')"),
  'Theme changes must not force a full dashboard render.');

assert.equal(pkg.scripts['test:phase2c-performance'],'node scripts/test-phase2c-performance.js');
assert.ok(perf.includes("observe('longtask'"),'Long Task attribution observer must remain installed.');
assert.ok(perf.includes('inputBlockingTasks')&&perf.includes('processingBlockingTasks'),
  'Each interaction must show Long Tasks overlapping input delay and JS processing.');
assert.ok(perf.includes('longTaskSamples:recentLongTasks.slice()'),
  'The performance report must include a bounded recent Long Task sample.');
const longTaskStart=perf.indexOf("observe('longtask'");
const longTaskEnd=perf.indexOf('// Event Timing entries',longTaskStart);
const longTaskObserver=perf.slice(longTaskStart,longTaskEnd);
assert.ok(longTaskStart>=0&&longTaskEnd>longTaskStart,'Long Task observer block must exist.');
assert.ok(!longTaskObserver.includes('containerSrc')&&!longTaskObserver.includes('sourceURL'),
  'Long Task samples must not export URL/source content.');
assert.match(sw,/salary-pro-v3-6-shell-70-build-1524-phase2e-theme-navigation/,'Offline shell cache must be advanced for Phase 2C.');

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
const phase2cCondition="github.head_ref == 'perf/build-1510-phase2c-interaction-smoothness'";
for(const name of requiredE5Steps){
 const i=workflowLines.findIndex(line=>line.includes('- name: '+name));
 assert.ok(i>=0,'Android workflow must retain '+name);
 assert.ok((workflowLines[i+1]||'').includes(phase2cCondition),
  'Phase 2C must run the complete Sally E5 step: '+name);
}
assert.ok(workflow.includes('Run Phase 2C interaction smoothness regression tests'),
  'Android CI must execute Phase 2C regression tests.');
for(const view of ['dashboard','entries','history','sally','settings','paysheet','profile'])
 assert.ok(html.includes('id="'+view+'"'),'Existing app view must remain: '+view);
for(const fn of ['calc','renderCore','renderSmartInsights','renderAttendanceCalendar','renderHistory','renderPaysheets'])
 assert.ok(html.includes('function '+fn+'(')||html.includes('async function '+fn+'('),'Existing feature function must remain: '+fn);

console.log('PASS instantaneous navigation and stable nav diagnostics');
console.log('PASS fixed chart layout and unchanged-chart redraw skipping');
console.log('PASS theme-aware chart cache invalidation');
console.log('PASS Long Task-to-interaction delay correlation');
console.log('PASS full Sally E5 offline build path retained');
console.log('PASS existing payroll and attendance feature surfaces retained');
