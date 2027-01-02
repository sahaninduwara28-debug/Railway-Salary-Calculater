'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'www','index.html'),'utf8');
const legacy=fs.readFileSync(path.join(root,'src','i18n','legacy-dom-translator.js'),'utf8');
const i18n=fs.readFileSync(path.join(root,'src','i18n','browser-entry.js'),'utf8');
const sw=fs.readFileSync(path.join(root,'www','sw.js'),'utf8');
const workflow=fs.readFileSync(path.join(root,'.github','workflows','android-apk.yml'),'utf8');
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));

assert.ok(html.includes('<script src="./salary-pro-legacy-language.js"></script>'),
  'The incremental legacy translation bundle must load before the inline application script.');
assert.ok(html.includes('window.SalaryProLegacyDomTranslator?.create({'),
  'The main app must initialise the legacy translator with the existing Sinhala dictionary.');
assert.ok(html.includes('legacyLanguageEngine?.start();'),
  'The first DOM index must start once and continue in idle batches.');
assert.ok(html.includes('legacyLanguageEngine.apply(lang,root||null)'),
  'Language changes must apply through the indexed translator.');
assert.ok(legacy.includes('function indexBatch(deadline)')&&legacy.includes('requestIdleCallback'),
  'Initial indexing must yield to the browser instead of performing a synchronous full DOM walk.');
assert.ok(legacy.includes('const textNodes=new Set();')&&legacy.includes('const attributeElements=new Set();'),
  'Only translatable text nodes and attribute elements should be revisited on each language switch.');
assert.ok(legacy.includes('function removeSubtree(rootNode)')&&legacy.includes('function reindexTextNode(node)'),
  'Dynamic content removal and app-generated text updates must keep the translation index valid.');
assert.ok(legacy.includes('[data-i18n-dynamic="true"]')&&legacy.includes('[data-i18n]'),
  'Legacy translations must not overwrite dynamic status text or i18next-managed content.');
assert.ok(legacy.includes("observer.observe(doc.body,{childList:true,subtree:true,characterData:true,attributes:true"),
  'Newly rendered and updated content must be indexed safely.');
assert.ok(html.includes("applyLanguage(document.getElementById('settings'))")&&
  html.includes("applyLanguage(document.getElementById('paysheet'))"),
  'Lazy Settings and Paysheet content must receive translations without a full-document scan.');
assert.ok(html.includes('applyLanguage(dialog);'),
  'Dynamically opened calendar history dialogs must receive translations immediately.');

const toggleStart=html.indexOf('function toggleLang(){');
const toggleEnd=html.indexOf('\n}',toggleStart);
assert.ok(toggleStart>=0&&toggleEnd>toggleStart,'The language toggle must remain available.');
const toggle=html.slice(toggleStart,toggleEnd);
assert.ok(toggle.includes('applyLanguage();')&&toggle.includes('SalaryProI18n?.changeLanguage(lang)'),
  'Both legacy and keyed translations must switch when the user changes language.');
assert.ok(!toggle.includes('querySelectorAll')&&!toggle.includes('createTreeWalker')&&!toggle.includes('document.querySelector'),
  'The language toggle must not walk or query the full DOM.');
assert.ok(toggle.includes("if(activeTab==='settings')")&&toggle.includes("if(activeTab==='entries')"),
  'Only visible Settings and Calendar views should be refreshed immediately.');
assert.ok(toggle.includes("markDirty?.('settings')")&&toggle.includes("markDirty?.('entries')"),
  'Hidden Settings and Calendar views must refresh lazily when opened.');

const changeStart=i18n.indexOf('async function changeLanguage(language)');
const changeEnd=i18n.indexOf('\nfunction locale()',changeStart);
const changeBody=i18n.slice(changeStart,changeEnd);
assert.ok(i18n.includes('const indexedElements = new Set();')&&i18n.includes('function applyIndexed()'),
  'The i18next runtime must cache elements with stable translation keys.');
assert.ok(changeBody.includes('applyIndexed();')&&!changeBody.includes('apply(document)'),
  'A language switch must apply indexed i18next elements rather than query the whole document again.');
assert.ok(i18n.includes('function registerSubtree(root = document)')&&i18n.includes('observer.observe(document.body'),
  'Dynamic i18next content must be registered from added subtrees.');
assert.ok(html.includes("window.SalaryProI18n?.ready?.then?.(()=>renderSalaryProUpdateBadge())")&&
  !html.includes("DOMContentLoaded',()=>window.SalaryProI18n?.changeLanguage(lang)"),
  'Startup must use the saved language already read by i18next instead of redundantly changing it a second time.');

assert.equal(pkg.scripts['build:legacy-language'],
  'esbuild src/i18n/legacy-dom-translator.js --bundle --minify --format=iife --platform=browser --target=es2020 --outfile=www/salary-pro-legacy-language.js');
assert.equal(pkg.scripts['test:legacy-language'],'node scripts/test-legacy-dom-translator.js');
assert.equal(pkg.scripts['test:phase2d-language'],'npm run test:legacy-language && node scripts/test-phase2d-language.js && npm run test:i18n');
assert.ok(sw.includes("'./salary-pro-legacy-language.js'"),
  'The incremental language bundle must be available offline.');
assert.match(sw,/salary-pro-v3-6-shell-69-build-1515-phase2d-incremental-language/,
  'The offline shell cache must be advanced for Phase 2D.');

const workflowLines=workflow.split(/\r?\n/);
assert.ok(workflow.includes('Run Phase 2D incremental language regression tests')&&
  workflow.includes('run: npm run test:phase2d-language'),
  'Android CI must run the Phase 2D language test suite.');
assert.ok(workflow.includes('Build incremental legacy language runtime')&&
  workflow.includes('run: npm run build:legacy-language'),
  'Android CI must build the new offline language runtime.');
const phase2dHead="github.head_ref == 'perf/build-1515-phase2d-incremental-language'";
const e5Steps=[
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
for(const name of e5Steps){
 const index=workflowLines.findIndex(line=>line.includes('- name: '+name));
 assert.ok(index>=0,'The Android workflow must retain '+name);
 assert.ok((workflowLines[index+1]||'').includes(phase2dHead),
  'Phase 2D must run full Sally E5 validation: '+name);
}
for(const view of ['dashboard','entries','history','sally','settings','paysheet','profile'])
 assert.ok(html.includes('id="'+view+'"'),'Existing app view must remain: '+view);
for(const fn of ['calc','renderCore','renderPaysheets','renderAttendanceCalendar','loadProfile','buildSettings'])
 assert.ok(html.includes('function '+fn+'(')||html.includes('async function '+fn+'('),
  'Existing app feature must remain: '+fn);

console.log('PASS incremental legacy language indexing and DOM-safe updates');
console.log('PASS i18next keyed-element index without repeated full-document scans');
console.log('PASS saved language startup without redundant language switching');
console.log('PASS lazy Settings, Paysheet and Calendar translation refresh');
console.log('PASS offline language bundle and versioned cache');
console.log('PASS full Sally E5 offline APK build and verification gates retained');
console.log('PASS existing payroll and feature screens retained');
