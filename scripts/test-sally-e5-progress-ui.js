'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const runtime = fs.readFileSync(path.join(root, 'src', 'sally-e5-engine.js'), 'utf8');
const facade = fs.readFileSync(path.join(root, 'src', 'sally-e5-runtime.js'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'www', 'sw.js'), 'utf8');
const downloadHelper = fs.readFileSync(path.join(root, 'src', 'sally-e5-download.mjs'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

assert.equal(pkg.devDependencies['@huggingface/transformers'], '4.3.2');
assert.ok(runtime.includes("env.cacheKey = 'salary-pro-sally-e5-cache-v3-bundled-assets'"),
  'A dedicated E5 cache key must isolate prior incomplete model-cache attempts.');
assert.ok(runtime.includes('env.useBrowserCache = true'));
assert.ok(runtime.includes("env.localModelPath = '/models/'"));
assert.ok(runtime.includes('env.allowRemoteModels = false'));
assert.ok(runtime.includes('configureModelSource'));
assert.ok(runtime.includes('env.useWasmCache = false'),
  'Bundled Android assets must disable WASM caching to avoid Cache API / blob-factory overhead.');
assert.ok(!runtime.includes("globalThis[Symbol.for('onnxruntime')]"),
  'E5 runtime must not rely on global Symbol.for(\'onnxruntime\'), which breaks supportedDevices in Transformers.js 4.3.2.');
assert.ok(runtime.includes("part === 'Xenova' && segments[index + 1] === 'multilingual-e5-small'"),
  'Local APK model URLs must resolve their full relative asset path for expected byte counts.');
assert.ok(runtime.includes('asset_bundle_verified'));
assert.ok(runtime.includes("if (!settled && typeof onProgress === 'function')"));
assert.ok(runtime.includes('settled = true;'));
assert.ok(html.includes('if(preparationSettled)return;'));
assert.ok(html.includes('preparationSettled=true;'));
assert.ok(pkg.scripts['build:sally-e5-runtime'].includes('--alias:onnxruntime-web/webgpu=onnxruntime-web/wasm'));
assert.ok(pkg.scripts['build:sally-e5-runtime'].includes('src/sally-e5-worker.js'));
assert.ok(facade.includes('new Worker(url.href'));
const onnxRuntimeSource = fs.readFileSync(path.join(root, 'src', 'sally-onnx-runtime.js'), 'utf8');
assert.ok(!runtime.includes("globalThis[Symbol.for('onnxruntime')] ="));
assert.ok(!onnxRuntimeSource.includes("globalThis[Symbol.for('onnxruntime')] ="));

assert.ok(runtime.includes("env.cacheKey = 'salary-pro-sally-e5-cache-v3-bundled-assets'"),
  'The Transformers.js model cache must be rotated to avoid reusing files corrupted by prior partial Range responses.');
assert.ok(runtime.includes('env.useWasmCache = true'));
assert.ok(runtime.includes('ModelRegistry.get_pipeline_files'));
assert.ok(runtime.includes('ModelRegistry.get_file_metadata'));
assert.ok(serviceWorker.includes("const CACHE_NAME = 'salary-pro-v3-6-shell-50-sally-e5-worker-google-profile-photo-urls'"),
  'The Android WebView app-shell cache version must change so the new index.html is installed.');

const E5_RUNTIME_CACHE_NAME = 'salary-pro-e5-runtime-v4.3.8-worker-offload';
assert.ok(serviceWorker.includes("const E5_RUNTIME_CACHE_NAME = '" + E5_RUNTIME_CACHE_NAME + "'"),
  'The E5 runtime bundle cache must be versioned whenever its download-recovery code changes.');
assert.ok(serviceWorker.includes("(key.startsWith('salary-pro-e5-runtime-') && key !== E5_RUNTIME_CACHE_NAME)"),
  'Activation must delete previous E5 runtime bundle caches.');
assert.ok(serviceWorker.includes("'./index.html'"),
  'The updated index.html must be part of the new service-worker app shell.');
assert.ok(html.includes('Auto-ready offline assistant · SW shell-50'),
  'The visible E5 panel must identify the refreshed download recovery UI.');
assert.ok(html.includes('id="sallyE5NetworkStatus"'));
assert.ok(html.includes('Android APK includes the pinned E5 model on-device'));
assert.ok(html.includes("info?.status==='asset_bundle'"));
assert.ok(html.includes("info?.status==='asset_bundle_verified'"));
assert.ok(html.includes('let sallyE5PreparationPromise=null;'));
assert.ok(html.includes('sallyPrepareE5Model({automatic:true})'));
assert.ok(html.includes('Search saved notes'));
assert.ok(!html.includes('SALLY_E5_DEMO_PASSAGES'));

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
assert.ok(html.includes('Search saved notes'));
assert.ok(html.includes("if(searchButton)searchButton.disabled=true;"));
assert.ok(html.includes("if(searchButton)searchButton.disabled=noteCount<1;"));
assert.ok(html.includes('NOT READY'));

console.log('PASS E5 loader uses an isolated browser cache, model-file preflight and full-cache verification.');
console.log('PASS UI handles manifest, initiate, download, file progress, total progress, done and ready events.');
console.log('PASS UI reports storage quota errors, waiting-for-progress, network retry/resume and cache verification states.');
console.log('PASS saved-source semantic search is enabled only when local knowledge notes are available.');

async function testE5RuntimeCacheInvalidation() {
  const handlers = {};
  const deletedCaches = [];
  const openedCaches = [];
  let clientsClaimed = false;
  const cacheNames = [
    'salary-pro-e5-runtime-v4.3.2',
    'salary-pro-e5-runtime-v4.3.1',
    E5_RUNTIME_CACHE_NAME,
    'unrelated-cache'
  ];
  const runtimeCache = {
    match: async () => null,
    put: async () => {}
  };
  const sandbox = {
    URL,
    Set,
    Response,
    fetch: async () => new Response('fresh E5 runtime bundle', { status: 200 }),
    caches: {
      keys: async () => cacheNames,
      delete: async name => { deletedCaches.push(name); return true; },
      open: async name => { openedCaches.push(name); return runtimeCache; }
    },
    self: {
      location: { href: 'https://salary-pro.test/sw.js', origin: 'https://salary-pro.test' },
      addEventListener: (name, handler) => { handlers[name] = handler; },
      skipWaiting: async () => {},
      clients: { claim: async () => { clientsClaimed = true; } }
    }
  };

  vm.runInNewContext(serviceWorker, sandbox, { filename: 'www/sw.js' });

  let activationPromise;
  handlers.activate({ waitUntil: promise => { activationPromise = promise; } });
  assert.ok(activationPromise, 'Service Worker activation must register its cache cleanup task.');
  await activationPromise;

  assert.deepEqual(
    [...deletedCaches].sort(),
    ['salary-pro-e5-runtime-v4.3.1', 'salary-pro-e5-runtime-v4.3.2'].sort(),
    'Activation must delete stale E5 runtime caches but keep the current cache.'
  );
  assert.equal(clientsClaimed, true, 'The updated Service Worker must claim existing clients.');

  let responsePromise;
  handlers.fetch({
    request: {
      method: 'GET',
      url: 'https://salary-pro.test/sally-e5-runtime.js',
      mode: 'cors'
    },
    respondWith: promise => { responsePromise = promise; }
  });
  assert.ok(responsePromise, 'The local E5 runtime request must be handled by the versioned cache.');
  const response = await responsePromise;
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'fresh E5 runtime bundle');
  assert.deepEqual(openedCaches, [E5_RUNTIME_CACHE_NAME],
    'The E5 runtime must be stored under the new cache version.');

  let workerResponsePromise;
  handlers.fetch({
    request: { method: 'GET', url: 'https://salary-pro.test/sally-e5-worker.js', mode: 'cors' },
    respondWith: promise => { workerResponsePromise = promise; }
  });
  assert.ok(workerResponsePromise, 'The E5 Worker script must also use the versioned runtime cache.');
  const workerResponse = await workerResponsePromise;
  assert.equal(workerResponse.status, 200);
  assert.deepEqual(openedCaches, [E5_RUNTIME_CACHE_NAME, E5_RUNTIME_CACHE_NAME]);
  console.log('PASS Service Worker removes stale E5 runtime caches and caches the Worker bundle.');
}

testE5RuntimeCacheInvalidation().catch(error => {
  console.error('FAIL E5 runtime Service Worker cache invalidation:', error);
  process.exitCode = 1;
});