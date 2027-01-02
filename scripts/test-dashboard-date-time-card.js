'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const sw=fs.readFileSync(path.join(root,'www','sw.js'),'utf8');

const headerStart=html.indexOf('<header class="app-topbar');
const headerEnd=html.indexOf('</header>',headerStart);
assert.ok(headerStart>=0&&headerEnd>headerStart,'The main app topbar must exist.');
const header=html.slice(headerStart,headerEnd+9);
assert.match(header,/<aside id="livePanel" class="date-time-charm"/);
assert.match(header,/aria-label="Current local date and time"/);
assert.match(header,/id="liveClock"/);
assert.match(header,/id="liveDate"/);
assert.equal((html.match(/id="liveClock"/g)||[]).length,1,'There must be exactly one clock target.');
assert.equal((html.match(/id="liveDate"/g)||[]).length,1,'There must be exactly one date target.');
assert.match(header,/<svg[^>]*viewBox="0 0 24 24"/);
assert.match(header,/<time id="liveClock"[^>]*datetime=""/);
assert.match(header,/<time id="liveDate"[^>]*datetime=""/);

const styleStart=html.indexOf('<style id="dateTimeCharmStyles">');
const styleEnd=html.indexOf('</style>',styleStart);
assert.ok(styleStart>=0&&styleEnd>styleStart,'The charm styles must be present.');
const styles=html.slice(styleStart,styleEnd);
assert.match(styles,/grid-template-areas:"brand clock" "actions clock"/);
assert.match(styles,/@media\(max-width:760px\)/);
assert.match(styles,/@media\(max-width:380px\)/);
assert.match(styles,/grid-template-columns:minmax\(0,1fr\) 88px/,'The charm must remain compact on narrow phones.');
assert.match(styles,/flex-wrap:nowrap!important/,'The header controls must remain on one line.');
assert.match(styles,/text-overflow:ellipsis/,'Long account names must truncate instead of pushing a button to another row.');
assert.match(styles,/dateTimeCharmGlow/);
assert.match(styles,/backdrop-filter:blur\(26px\) saturate\(190%\)/,'Liquid glass must use a blurred translucent backdrop.');
assert.match(styles,/background:[\s\S]*rgba\(10,37,64,\.30\)/,'The glass base must remain translucent, not opaque navy.');
assert.match(styles,/inset 0 1px 0 rgba\(255,255,255,\.48\)/,'The card must have an inner glass-edge highlight.');
assert.match(styles,/dateTimeCharmSweep|liquidGlassSweep/,'A soft moving glass reflection must be present.');
assert.match(styles,/\.date-time-charm:after/,'The moving glass reflection layer must exist.');
assert.match(styles,/\.date-time-charm:before/,'The refractive highlight layer must exist.');
assert.match(styles,/prefers-reduced-motion:reduce/,'Glass reflections must respect reduced-motion preferences.');
assert.match(styles,/@media\(prefers-reduced-motion:reduce\)/);
assert.match(styles,/body\.light/);
assert.ok(!/header\.app-topbar #livePanel\s*\{[^}]*display:\s*none/.test(styles),
  'The date/time charm must remain visible on mobile.');

const clockStart=html.indexOf('function updateLiveClock(){');
const clockEnd=html.indexOf('\nfunction clearSensitiveDialogFields()',clockStart);
assert.ok(clockStart>=0&&clockEnd>clockStart,'Live local clock updater must exist.');
const clockSource=html.slice(clockStart,clockEnd);
const clock={textContent:'',dateTime:''},date={textContent:'',dateTime:''};
const context={
  Date,Intl,lang:'en',
  window:{SalaryProI18n:{locale:()=> 'en-LK'}},
  document:{getElementById(id){return id==='liveClock'?clock:id==='liveDate'?date:null;}}
};
vm.runInNewContext(clockSource+'\nupdateLiveClock();',context);
assert.match(clock.textContent,/\d{1,2}:\d{2}:\d{2}\s*(AM|PM)/i,'Clock must show hours, minutes and seconds.');
assert.ok(date.textContent&&/\d{4}/.test(date.textContent),'Date should include a year.');
assert.match(clock.dateTime,/^\d{4}-\d{2}-\d{2}T/,'Clock should expose a machine-readable timestamp.');
assert.match(date.dateTime,/^\d{4}-\d{2}-\d{2}$/,'Date should expose a machine-readable local date.');
assert.match(clockSource,/hour12:true/);
assert.match(clockSource,/second:'2-digit'/,'The live clock formatter must include seconds.');
assert.match(clockSource,/lang==='si'\?'si-LK':'en-LK'/);
assert.match(sw,/salary-pro-v3-6-shell-69-build-1515-phase2d-incremental-language/);
assert.match(html,/document\.addEventListener\('visibilitychange',[\s\S]*updateLiveClock\(\)/,
  'The clock must refresh when the app returns from the background.');
assert.match(html,/RAILWAY PAYROLL · MONTHLY OVERVIEW/);
assert.match(html,/dashboard-summary-grid/);
assert.match(html,/mainBottomNav/);

console.log('PASS compact clock charm and one-line header action controls.');
console.log('PASS live local clock displays seconds in the active app language.');
console.log('PASS live local time and date update in the active app language and use accessible time elements.');
console.log('PASS responsive narrow-phone layout, theme styling and reduced-motion accessibility are covered.');
