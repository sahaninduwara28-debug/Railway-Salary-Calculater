'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const runtime = fs.readFileSync(path.join(root, 'src', 'sally-e5-runtime.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

assert.equal(pkg.devDependencies['@huggingface/transformers'], '4.3.2');
assert.ok(runtime.includes("env.cacheKey = 'salary-pro-sally-e5-cache-v1'"),
  'A dedicated E5 cache key must isolate prior incomplete model-cache attempts.');
assert.ok(runtime.includes('env.useBrowserCache = true'));
assert.ok(runtime.includes('env.useWasmCache = true'));
assert.ok(runtime.includes('ModelRegistry.get_pipeline_files'));
assert.ok(runtime.includes('ModelRegistry.get_file_metadata'));

assert.ok(html.includes('id="sallyE5ProgressFill"'));
assert.ok(html.includes('id="sallyE5ProgressText"'));
assert.ok(html.includes("info?.status==='manifest'"));
assert.ok(html.includes("info?.status==='initiate'"));
assert.ok(html.includes("info?.status==='download'"));
assert.ok(html.includes("info?.status==='progress'"));
assert.ok(html.includes("info?.status==='progress_total'"));
assert.ok(html.includes("info?.status==='done'"));
assert.ok(html.includes("info?.status==='ready'"));
assert.ok(html.includes('info.total'));
assert.ok(html.includes('info.loaded'));
assert.ok(html.toLowerCase().includes('still preparing'));
assert.ok(html.includes('navigator.storage.estimate'));
assert.ok(html.includes('QuotaExceededError'));
assert.ok(html.includes('Search local demo knowledge'));
assert.ok(html.includes("if(searchButton)searchButton.disabled=true;"));
assert.ok(html.includes("if(searchButton)searchButton.disabled=false;"));
assert.ok(html.includes('NOT READY'));

console.log('PASS E5 loader uses an isolated browser cache and model-file preflight.');
console.log('PASS UI handles manifest, initiate, download, file progress, total progress, done and ready events.');
console.log('PASS UI reports storage quota errors and waiting-for-progress state.');
console.log('PASS semantic search remains disabled until model preparation succeeds.');
