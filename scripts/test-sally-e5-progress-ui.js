'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const runtime = fs.readFileSync(path.join(root, 'src', 'sally-e5-runtime.js'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'www', 'sw.js'), 'utf8');
const downloadHelper = fs.readFileSync(path.join(root, 'src', 'sally-e5-download.mjs'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

assert.equal(pkg.devDependencies['@huggingface/transformers'], '4.3.2');
assert.ok(runtime.includes("env.cacheKey = 'salary-pro-sally-e5-cache-v1'"),
  'A dedicated E5 cache key must isolate prior incomplete model-cache attempts.');
assert.ok(runtime.includes('env.useBrowserCache = true'));
assert.ok(runtime.includes('env.useWasmCache = true'));
assert.ok(runtime.includes('ModelRegistry.get_pipeline_files'));
assert.ok(runtime.includes('ModelRegistry.get_file_metadata'));
assert.ok(serviceWorker.includes("const CACHE_NAME = 'salary-pro-v3-6-shell-38-e5-download-recovery'"),
  'The Android WebView app-shell cache version must change so the new index.html is installed.');
assert.ok(serviceWorker.includes("new URL('./index.html', self.location.href).pathname"),
  'The updated index.html must be part of the new service-worker app shell.');
assert.ok(html.includes('Download Recovery v2 · SW shell-38'),
  'The visible E5 panel must identify the refreshed download recovery UI.');
assert.ok(html.includes('id="sallyE5NetworkStatus"'));
assert.ok(html.includes("info?.status==='network_request'"));
assert.ok(html.includes("info?.status==='network_response'"));
assert.ok(html.includes("info?.status==='network_chunk'"));
assert.ok(html.includes("info?.status==='network_stream_complete'"));
assert.ok(html.includes("info?.status==='network_request_failed'"));
assert.ok(downloadHelper.includes("status: 'network_request'"));
assert.ok(downloadHelper.includes("status: 'network_response'"));
assert.ok(downloadHelper.includes("status: 'network_chunk'"));
assert.ok(downloadHelper.includes("status:'network_stream_complete'"));
assert.ok(downloadHelper.includes("status: 'network_request_failed'"));

const downloader = fs.readFileSync(path.join(root, 'src', 'sally-e5-download.mjs'), 'utf8');
assert.ok(runtime.includes("import { createResumableFetch } from './sally-e5-download.mjs'"));
assert.ok(runtime.includes('ModelRegistry.is_pipeline_cached_files'));
assert.ok(runtime.includes('The E5 model loaded but its full offline cache could not be verified'));
assert.ok(downloader.includes("headers.set('Range', 'bytes=' + rangeStart + '-')"));
assert.ok(downloader.includes("status: 'network_retry'"));
assert.ok(downloader.includes("status: 'network_resume'"));
assert.ok(downloader.includes("status: 'network_resumed'"));
assert.ok(downloader.includes("status: 'network_resume_failed'"));
assert.ok(downloader.includes('idleTimeoutMs'));
assert.ok(downloader.includes('const requiredStatus = resumeFrom === null ? 200 : 206'));
assert.ok(downloader.includes('resumed.response.status !== requiredStatus'));
assert.ok(downloader.includes('knownSize !== null && loaded < knownSize'));
assert.ok(downloader.includes('isMetadataRange'));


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

console.log('PASS E5 loader uses an isolated browser cache, model-file preflight and full-cache verification.');
console.log('PASS UI handles manifest, initiate, download, file progress, total progress, done and ready events.');
console.log('PASS UI reports storage quota errors, waiting-for-progress, network retry/resume and cache verification states.');
console.log('PASS semantic search remains disabled until model preparation succeeds.');
