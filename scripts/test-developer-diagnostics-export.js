#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');

const html=fs.readFileSync(path.join(__dirname,'..','www','index.html'),'utf8');
const exportButton=html.match(/<button[^>]*onclick="exportDeveloperDiagnostics\(\)"[^>]*>Download ChatGPT JSON<\/button>/);
const copyButton=html.match(/<button[^>]*onclick="copyDeveloperDiagnostics\(\)"[^>]*>Copy JSON<\/button>/);
assert.ok(exportButton,'Download ChatGPT JSON must call the export handler');
assert.ok(copyButton,'Copy JSON must retain a separate clipboard handler');

const start=html.indexOf('async function exportDeveloperDiagnostics(){');
const end=html.indexOf('\nasync function copyDeveloperDiagnostics(){',start);
assert.ok(start>=0&&end>start,'Native-aware diagnostics export handler must exist');
const handler=html.slice(start,end);
assert.match(handler,/window\.Capacitor\?\.Plugins\?\.SalaryProFileExport/,'Android export must use the registered native file bridge');
assert.match(handler,/await nativeExporter\.saveTextFile\(/,'Android JSON must be written through MediaStore');
assert.match(handler,/mimeType:'application\/json'/,'Native export must be saved as JSON');
assert.match(handler,/Downloads\/Salary Pro\//,'User must be told the saved Downloads location');
assert.match(handler,/downloadBlob\(/,'Non-native browsers must retain a standard download fallback');
assert.doesNotMatch(handler,/copyDeveloperDiagnostics|clipboard\.writeText|execCommand/,'Download must never call the clipboard path');
assert.match(handler,/Could not save the diagnostic JSON/,'Export failures must be visible instead of silently copying');
assert.match(html,/function downloadBlob\(blob,name\)\{[\s\S]*?a\.appendChild|function downloadBlob/,'Shared browser download helper must remain present');
assert.ok(html.includes('developer_diagnostics.export.succeeded'),'Successful exports must be recorded without including report content');
assert.ok(html.includes('developer_diagnostics.export.failed'),'Failed exports must be recorded without including report content');

console.log('PASS Download ChatGPT JSON saves through Android MediaStore and remains separate from Copy JSON');
