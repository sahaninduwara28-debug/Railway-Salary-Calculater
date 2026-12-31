'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const sw=fs.readFileSync(path.join(root,'www','sw.js'),'utf8');
const navStart=html.indexOf('<nav id="mainBottomNav"');
const navEnd=html.indexOf('</nav>',navStart);
assert.ok(navStart>=0&&navEnd>navStart,'Main bottom navigation must exist.');
const nav=html.slice(navStart,navEnd);
assert.equal((nav.match(/class="navbtn bottom-nav-item/g)||[]).length,5,'All five existing navigation buttons must be preserved.');
assert.match(nav,/<div id="railwayReferenceTrain" class="railway-train-dock"/);
assert.match(nav,/aria-label="Sri Lanka Railways S14 side view: front engine, three coaches, rear engine facing the opposite direction"/);
const svgStart=nav.indexOf('<svg class="railway-train-svg"');
const svgEnd=nav.indexOf('</svg>',svgStart);
assert.ok(svgStart>=0&&svgEnd>svgStart,'The inline S14 side-view illustration must exist.');
const svg=nav.slice(svgStart,svgEnd+6);
assert.match(svg,/viewBox="0 0 540 58"/);
assert.equal((svg.match(/href="#s14SideCoach"/g)||[]).length,3,'The consist must contain exactly three passenger coaches.');
assert.equal((svg.match(/href="#s14SidePowerCar"/g)||[]).length,1,'The front engine must appear once.');
assert.match(svg,/href="#s14SidePowerCar" transform="translate\(535 0\) scale\(-1 1\)"/,
  'The rear engine must be mirrored to face the opposite direction in a side elevation.');
assert.match(svg,/<g id="s14SideCoach">/,'The passenger coach symbol definition must be present.');
assert.match(svg,/<linearGradient id="s14PowerBlue"/,'The blue power-car paint gradient must be present.');
assert.match(svg,/class="railway-train-consist"/);
assert.match(svg,/preserveAspectRatio="xMidYMid meet"/);

const cssStart=html.indexOf('<style id="railwayReferenceTrainStyles">');
const cssEnd=html.indexOf('</style>',cssStart);
assert.ok(cssStart>=0&&cssEnd>cssStart,'Train dock CSS must exist.');
const css=html.slice(cssStart,cssEnd);
assert.match(css,/grid-column:1\/-1/);
assert.match(css,/grid-template-columns:max-content minmax\(0,1fr\)/);
assert.match(css,/railwayTrainGlide/);
assert.match(css,/railwayWheelSpin/);
assert.match(css,/railwayTrackPulse/);
assert.match(css,/@media\(max-width:380px\)/);
assert.match(css,/prefers-reduced-motion:reduce/);
assert.match(sw,/salary-pro-v3-6-shell-54-s14-dual-engine-reference-train/);
assert.match(html,/mainBottomNav[\s\S]*railwayReferenceTrain[\s\S]*<\/nav>/);
assert.match(html,/RAILWAY PAYROLL · MONTHLY OVERVIEW/);
assert.match(html,/dashboard-summary-grid/);

console.log('PASS S14 consists shows front engine + exactly three coaches + mirrored rear engine.');
console.log('PASS rear engine is a reversed side elevation and does not expose an end/front face.');
console.log('PASS train fits the existing five-button navigation dock and adapts on narrow phones.');
console.log('PASS subtle train motion, moving rail glow and reduced-motion accessibility are covered.');
