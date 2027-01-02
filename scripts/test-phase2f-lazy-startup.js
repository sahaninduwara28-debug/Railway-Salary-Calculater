'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const lazy=fs.readFileSync(path.join(root,'www','salary-pro-lazy-loader.js'),'utf8');
const profile=fs.readFileSync(path.join(root,'www','railway-profile-integration.js'),'utf8');
const researchLoader=fs.readFileSync(path.join(root,'www','railway-research-reference.js'),'utf8');
const researchBridge=fs.readFileSync(path.join(root,'www','railway-research-reference-bridge.js'),'utf8');
const serviceWorker=fs.readFileSync(path.join(root,'www','sw.js'),'utf8');
const vault=fs.readFileSync(path.join(root,'www','vault.js'),'utf8');
const workflow=fs.readFileSync(path.join(root,'.github','workflows','android-apk.yml'),'utf8');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));

const lazyTag=html.indexOf('<script src="./salary-pro-lazy-loader.js"></script>');
const performanceTag=html.indexOf('<script src="./salary-pro-performance.js"></script>');
const mainScript=html.indexOf('<script>\n');
assert.ok(performanceTag>=0&&lazyTag>performanceTag&&mainScript>lazyTag,
  'The small lazy loader must be available before the main app inline code.');

const optionalStartupScripts=[
 'railway-profile-integration.js',
 'railway-salary-reference.js',
 'railway-roadmap-pages.js',
 'railway-holiday-calendar.js',
 'sally-auto-learning.js',
 'lab01-duty-roster-engine.js',
 'lab01-duty-roster-app.js',
 'railway-ot-holiday-engine.js',
 'railway-ot-holiday-advisor.js',
 'salary-live-tracker.js'
];
for(const asset of optionalStartupScripts){
 assert.ok(!html.includes('<script src="./'+asset+'"></script>'),
  'Optional module must not be statically executed on app startup: '+asset);
 assert.ok(serviceWorker.includes("'./"+asset+"'"),
  'Optional module must remain available in the offline app shell: '+asset);
 assert.ok(lazy.includes("'./"+asset+"'"),
  'Optional module must remain reachable from the lazy loader: '+asset);
}

assert.ok(lazy.includes('const scripts=new Map();')&&lazy.includes('const modules=new Map();'),
  'Lazy script and feature requests must be deduplicated in memory.');
assert.ok(lazy.includes('const scriptKey=src;')&&lazy.includes('scripts.set(scriptKey,promise)')&&lazy.includes('scripts.delete(scriptKey)'),
  'Shared script URLs must use one deduplicated load promise and permit retry after a failed load.');
for(const [feature,view] of [
 ['profile','profile'],
 ['railwaySalaryReference','railwaySalaryTools'],
 ['roadmapPages','more'],
 ['holidayCalendar','publicHolidayCalendar'],
 ['sally','sally'],
 ['dutyRoster','dutyRoster'],
 ['salaryLive','salaryLive'],
 ['railwayOTAdvisor','railwayOTAdvisor']
]){
 assert.ok(lazy.includes("if(name==='"+feature+"')")||lazy.includes(view+':['),
  'Lazy feature route must exist: '+feature);
}
assert.ok(lazy.includes('requestIdleCallback')&&lazy.includes("schedule('roadmapPages',250)"),
  'Non-critical roadmap pages must be scheduled after the initial More screen paint.');
assert.ok(html.includes('SalaryProLazyModules?.onView?.(id)'),
  'Navigation must load optional feature modules when their screens are first opened.');

assert.ok(html.includes("SalaryProLazyModules?.load('profile')")&&
  html.includes("async function saveGate()")&&html.includes('await window.SalaryProRailwayProfile?.readyPromise'),
  'First-time profile entry must load railway profile options and wait for readiness before saving.');
assert.ok(html.includes("function loadProfile(){window.SalaryProLazyModules?.load('profile')"),
  'The existing profile screen must trigger first-use profile loading.');
assert.ok(profile.includes('readyPromise:null')&&profile.includes('readyPromise=initialise()')&&
  profile.includes('return Promise.all(['),
  'Profile integration must expose a promise that resolves after profile reference hydration.');
assert.ok(!profile.includes('installResearchReference'),
  'Profile data bootstrap must not trigger the large Railway Research core loader.');

assert.ok(!researchLoader.includes('  start().catch(')&&researchLoader.includes('function load()')&&
  researchLoader.includes('global.SalaryProRailwayResearchLoader'),
  'The compressed Railway Research core must remain unloaded until its explicit load() request.');
assert.ok(researchLoader.includes('new Response(stream).text()')&&researchLoader.includes('URL.createObjectURL'),
  'Railway Research decompression and Blob script execution must occur inside its lazy load path.');
assert.ok(researchBridge.includes('looksLikeRailwayResearchQuestion')&&
  researchBridge.includes('await loader.load()')&&researchBridge.includes('original.apply(this, arguments)'),
  'Sally must load the official Railway Research core only for matching queries and otherwise preserve the original handler.');
assert.ok(html.includes("SalaryProLazyModules?.load('sally')"),
  'Sally screen/first-send path must initialize its optional research and learning extensions.');

const firebaseStart=html.indexOf('async function loadFirebaseInternal(){');
const firebaseEnd=html.indexOf('\nasync function retrySallyAppCheckForCloudAI',firebaseStart);
assert.ok(firebaseStart>=0&&firebaseEnd>firebaseStart,'Firebase internal initialization must remain present.');
const firebase=html.slice(firebaseStart,firebaseEnd);
for(const name of ['firebase-app.js','firebase-auth.js','firebase-firestore.js','firebase-functions.js'])
 assert.ok(firebase.includes(name),'Core Firebase feature must remain supported: '+name);
assert.ok(!firebase.includes("import('https://www.gstatic.com/firebasejs/12.8.0/firebase-ai.js')"),
  'Firebase AI Logic must not be imported during normal Firebase startup.');
const authListener=firebase.indexOf('if(fbAuthListener!==auth)');
const appCheck=firebase.indexOf('const appCheckInitializationStartedAt=');
assert.ok(authListener>=0&&appCheck>authListener,
  'Auth state restore must start before the slower App Check / Play Integrity initialization.');
assert.ok(firebase.includes('fbAppCheckInitializationPromise=new Promise')&&
  firebase.includes('releaseAppCheckInitialization?.(fbAppCheckReady)')&&
  firebase.includes('releaseAppCheckInitialization?.(false)'),
  'The App Check readiness promise must resolve after initialization and also on failure.');
assert.ok(html.includes('let releaseAppCheckInitialization=null;'),
  'Firebase startup must keep the App Check resolver visible to its error path.');
assert.ok(html.includes('let firebaseLoadPromise=null;')&&
  html.includes('if(firebaseLoadPromise)return firebaseLoadPromise;'),
  'Overlapping Firebase requests must share a single initialization promise.');
assert.ok(html.includes('function scheduleFirebaseStartup()')&&
  html.includes('requestIdleCallback(begin,{timeout:1600})'),
  'Firebase startup must be deferred into an idle/timeout task after the local UI becomes usable.');
const startStart=html.indexOf('async function startApp(){');
const startEnd=html.indexOf('\nasync function unlockVaultAtStartup',startStart);
const startBody=html.slice(startStart,startEnd);
assert.ok((startBody.match(/scheduleFirebaseStartup\(\);/g)||[]).length===3,
  'All normal, encrypted-vault and recovery startup paths must schedule Firebase without awaiting it.');
assert.ok(!/await\s+loadFirebase\s*\(/.test(startBody),
  'Local startup must never wait for Firebase SDK or App Check network work.');

const sallyModelStart=html.indexOf('async function ensureSallyGeminiModels(){');
const sallyModelEnd=html.indexOf('\nasync function sallyAskCloudAI',sallyModelStart);
assert.ok(sallyModelStart>=0&&sallyModelEnd>sallyModelStart,'Lazy Gemini Cloud model factory must exist.');
const sallyModel=html.slice(sallyModelStart,sallyModelEnd);
assert.ok(sallyModel.includes("import('https://www.gstatic.com/firebasejs/12.8.0/firebase-ai.js')")&&
  sallyModel.includes('await fbAppCheckInitializationPromise')&&sallyModel.includes('fbAppCheckReady'),
  'Gemini AI SDK/model creation must occur only after a successful App Check initialization.');
const cloudStart=html.indexOf('async function sallyAskCloudAI(question,researchContext=null){');
const cloudEnd=html.indexOf('\nasync function sallyHandleMessage',cloudStart);
const cloud=html.slice(cloudStart,cloudEnd);
assert.ok(cloud.indexOf('sallyCloudQuestionIsPrivate(question)')<cloud.indexOf('await ensureSallyGeminiModels()'),
  'Private salary, attendance and account questions must be rejected before importing Gemini Cloud AI.');
assert.ok(cloud.includes('await ensureSallyGeminiModels()'),
  'Eligible Cloud AI requests must lazily initialize their model on first use.');
assert.ok(html.includes('await fbAppCheckInitializationPromise;if(!fbAppCheckReady)throw new Error(') &&
  html.includes('Secure Cloud Functions remain disabled.'),
  'Cloud Functions must be blocked unless secure App Check initialization succeeds.');
assert.ok(html.includes('await fbAppCheckInitializationPromise;\n  if(!fbAppCheckReady)'),
  'Automatic cloud synchronization must not access Firestore before secure App Check is ready.');

const startAppPos=html.indexOf('async function startApp(){');
const vaultCheckPos=html.indexOf('await window.SalaryProVault.isEnabled()',startAppPos);
const startupUiPos=html.indexOf('await completeAppStartup()',startAppPos);
assert.ok(vaultCheckPos>startAppPos&&startupUiPos>vaultCheckPos,
  'The encrypted vault security check must remain ahead of the usable app UI.');
assert.ok(vault.includes('async function isEnabled()')&&vault.includes('const envelope = await idbGet()'),
  'The authoritative IndexedDB encrypted-vault check must be preserved.');

assert.match(serviceWorker,/salary-pro-v3-6-shell-71-build-1529-phase2f-lazy-startup/,
  'The offline app shell cache must be versioned for Phase 2F.');
assert.ok(serviceWorker.includes("'./salary-pro-lazy-loader.js'"),
  'The lazy loader itself must be cached for offline operation.');
assert.equal(pkg.scripts['test:phase2f-lazy-startup'],'node scripts/test-phase2f-lazy-startup.js');
assert.ok(workflow.includes('Run Phase 2F lazy startup regression tests')&&
  workflow.includes('run: npm run test:phase2f-lazy-startup'),
  'Android CI must run Phase 2F lazy startup regression tests.');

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
const branchGate="github.head_ref == 'perf/build-1529-phase2f-lazy-startup'";
for(const name of e5Names){
 const i=workflowLines.findIndex(line=>line.includes('- name: '+name));
 assert.ok(i>=0,'Android CI must retain '+name);
 assert.ok((workflowLines[i+1]||'').includes(branchGate),
  'Phase 2F must run the complete Sally E5 validation step: '+name);
}

for(const fn of [
 'calc','renderCore','renderChart','renderAttendanceCalendar','renderPaysheets',
 'renderHistory','renderOTLedger','persistLocalOnly','persistAndConfirm','saveProfile','saveGate',
 'unlockVaultAtStartup','lockVaultForInactivity'
]){
 assert.ok(html.includes('function '+fn+'(')||html.includes('async function '+fn+'('),
  'Existing salary, OT, leave, payroll, security and data-save function must remain: '+fn);
}
const duty=fs.readFileSync(path.join(root,'www','lab01-duty-roster-engine.js'),'utf8');
const live=fs.readFileSync(path.join(root,'www','salary-live-tracker.js'),'utf8');
const ot=fs.readFileSync(path.join(root,'www','railway-ot-holiday-engine.js'),'utf8');
assert.ok(duty.includes('window')||duty.includes('SalaryProLab01'),'Duty roster engine must remain in the build.');
assert.ok(live.includes('SalaryProSalaryLiveTracker'),'Salary Live Tracker must remain in the build.');
assert.ok(ot.includes('countDailyOvertime')&&ot.includes('section10Eligibility'),
  'Read-only Railway OT and holiday guidance rules must remain in the build.');

console.log('PASS optional feature scripts are deduplicated and loaded only by their first-use routes');
console.log('PASS Profile integration and canonical profile data are loaded before extended profile saves');
console.log('PASS compressed Railway Research core is deferred until an eligible Sally question');
console.log('PASS Firebase Auth is restored before App Check and Firebase startup is idle-scheduled');
console.log('PASS Gemini Cloud AI SDK/models are loaded only after privacy and App Check gates');
console.log('PASS Vault IndexedDB security check remains first and encrypted-vault flows are retained');
console.log('PASS every optional lazy feature remains available from the offline shell');
console.log('PASS full Sally E5 offline APK validation and existing payroll feature surfaces are retained');
