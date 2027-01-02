'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const sw=fs.readFileSync(path.join(root,'www','sw.js'),'utf8');
const workflow=fs.readFileSync(path.join(root,'.github','workflows','android-apk.yml'),'utf8');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));

const themeStart=html.indexOf('function toggleTheme(){');
const themeEnd=html.indexOf('\n}',themeStart);
assert.ok(themeStart>=0&&themeEnd>themeStart,'Theme toggle must remain available.');
const theme=html.slice(themeStart,themeEnd);
assert.ok(theme.includes("body.classList.add('salary-pro-theme-switching')")&&theme.includes("body.classList.toggle('light')"),
  'Theme changes must enter a temporary transition-suppression state before changing the palette.');
assert.ok(theme.includes('salaryProThemeChartPending=true')&&theme.includes('salaryProNextFrame('),
  'Theme chart work must be deferred to a browser frame.');
assert.ok(!theme.includes('renderActiveTab(')&&!theme.includes("markDirty?.('dashboard')"),
  'Theme switching must not synchronously rebuild the whole Dashboard.');
assert.ok(theme.includes('salary-pro-theme-switching')&&theme.includes('salaryProThemeSwitchToken'),
  'Rapid theme toggles must leave the temporary transition state consistent.');
assert.ok(theme.includes("theme.frame_commit"),
  'Theme diagnostics must report when the visual update has crossed its frame boundary.');
assert.ok(html.includes('function refreshPendingThemeChart()')&&
  html.includes("getActiveTab?.()!=='dashboard'")&&html.includes("window.SalaryProPerformance?.record?.('theme.chart_refresh'"),
  'Only the visible Dashboard chart may be redrawn after a theme change.');
assert.ok(html.includes('id="themeToggleBtn" class="btn" data-action="theme-toggle"'),
  'The theme control must have a stable, content-free diagnostic action label.');

assert.ok(html.includes('body.salary-pro-theme-switching .card')&&
  html.includes('body.salary-pro-theme-switching .navbtn')&&
  html.includes('body.salary-pro-theme-switching .input')&&
  html.includes('transition:none!important'),
  'Theme palette changes must suppress expensive card and control transitions for the swap frame.');

const tabStart=html.indexOf('function tab(id,btn){');
const tabEnd=html.indexOf('\nfunction openSettingsPage',tabStart);
assert.ok(tabStart>=0&&tabEnd>tabStart,'Navigation function must remain available.');
const tab=html.slice(tabStart,tabEnd);
assert.ok(tab.includes("document.body.classList.add('salary-pro-navigation-ready')"),
  'Navigation must set a persistent reduced-motion state before showing a previously hidden view.');
assert.ok(tab.includes('salaryProNextFrame(()=>{')&&tab.includes('window.scrollTo?.(0,0)'),
  'Navigation scroll reset must occur on a scheduled browser frame.');
assert.ok(!tab.includes("window.scrollTo?.(0,0);return true"),
  'Navigation must not force scroll reset synchronously inside the click handler.');
assert.ok(tab.includes("navigation.view_update")&&tab.includes("navigation.scroll_reset")&&tab.includes("navigation.frame_commit"),
  'Navigation diagnostics must separate view update, scroll reset and next-frame commit.');
assert.ok(html.includes('body.salary-pro-navigation-ready section.tabview{animation:none!important}')&&
  html.includes('body.salary-pro-navigation-ready section.tabview .card{animation:none!important}'),
  'Previously hidden tab pages must not replay section/card entrance animations on each visit.');
assert.ok(html.includes("'toggleTheme'"),
  'Theme handler must be included in privacy-safe function timing instrumentation.');

assert.equal(pkg.scripts['test:phase2e-theme-navigation'],'node scripts/test-phase2e-theme-navigation.js');
assert.ok(workflow.includes('Run Phase 2E theme and navigation regression tests')&&
  workflow.includes('run: npm run test:phase2e-theme-navigation'),
  'Android CI must run the Phase 2E regression suite.');
assert.match(sw,/salary-pro-v3-6-shell-70-build-1524-phase2e-theme-navigation/,
  'Offline shell cache must be versioned for Phase 2E.');

const e5Names=[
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
const branchGate="github.head_ref == 'perf/build-1524-phase2e-theme-navigation'";
for(const name of e5Names){
 const i=workflowLines.findIndex(line=>line.includes('- name: '+name));
 assert.ok(i>=0,'Android CI must retain '+name);
 assert.ok((workflowLines[i+1]||'').includes(branchGate),
  'Phase 2E must execute the complete Sally E5 validation step: '+name);
}
for(const fn of ['calc','renderCore','renderChart','renderAttendanceCalendar','renderPaysheets','renderHistory'])
 assert.ok(html.includes('function '+fn+'(')||html.includes('async function '+fn+'('),
  'Existing app functionality must remain: '+fn);
assert.ok(html.includes("['calc','render','renderCore'")&&html.includes("'renderAttendanceCalendar'"),
  'Existing salary, attendance and rendering performance instrumentation must remain.');

console.log('PASS theme palette changes without full Dashboard re-render');
console.log('PASS deferred and token-safe chart refresh');
console.log('PASS transition suppression during theme swap');
console.log('PASS stable theme action diagnostics');
console.log('PASS animation-free tab re-entry and frame-scheduled scroll reset');
console.log('PASS granular theme/navigation performance measurements');
console.log('PASS all salary/attendance features and full Sally E5 APK gates retained');
