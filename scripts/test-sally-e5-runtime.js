'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const runtime = fs.readFileSync(path.join(root, 'src', 'sally-e5-engine.js'), 'utf8');
const facade = fs.readFileSync(path.join(root, 'src', 'sally-e5-runtime.js'), 'utf8');
const workerEntry = fs.readFileSync(path.join(root, 'src', 'sally-e5-worker.js'), 'utf8');
const workerCore = fs.readFileSync(path.join(root, 'src', 'sally-e5-worker-core.mjs'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'www', 'sw.js'), 'utf8');
const onnxRuntime = fs.readFileSync(path.join(root, 'src', 'sally-onnx-runtime.js'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'android-apk.yml'), 'utf8');
assert.match(pkg.scripts['build:sally-e5-runtime'], /--alias:onnxruntime-web\/webgpu=onnxruntime-web\/wasm/);
assert.doesNotMatch(runtime, /globalThis\[Symbol\.for\(['"]onnxruntime['"]\)\]\s*=/);
assert.doesNotMatch(onnxRuntime, /globalThis\[Symbol\.for\(['"]onnxruntime['"]\)\]\s*=/);
assert.match(runtime, /device:\s*['"]wasm['"]/);
assert.match(runtime,/MAX_SEARCH_DOCUMENTS = 8/);
assert.match(runtime,/documentEmbeddingCache/);
assert.match(runtime,/reusedDocumentEmbeddings/);
assert.match(runtime,/MAX_DOCUMENT_EMBEDDING_CACHE_ENTRIES = 3/);
assert.match(runtime,/Offline semantic search accepts between 2 and /);
assert.match(runtime,/globalThis\.SalaryProE5Model = Object\.freeze/);
assert.match(runtime,/globalThis\.__SALARY_PRO_NATIVE_ANDROID__ === true/);
assert.match(runtime,/warmup_started/);
assert.match(runtime,/warmup_completed/);
assert.match(facade,/new Worker\(url\.href/);
assert.doesNotMatch(facade,/@huggingface\/transformers|onnxruntime-web|pipeline\(/);
assert.match(facade,/SallyE5WorkerTimeoutError/);
assert.match(workerEntry,/installSallyE5Worker\(globalThis, globalThis\.SalaryProE5Model\)/);
assert.match(workerCore,/return queue;/);
assert.match(serviceWorker,/sally-e5-worker\.js/);
assert.match(pkg.scripts['test:sally-e5-worker'],/test-sally-e5-worker\.mjs/);

assert.match(runtime, /env\.backends\.onnx\.wasm\.wasmPaths\s*=/);
assert.match(runtime, /progress_callback:\s*detail\s*=>\s*\{[\s\S]{0,160}!\s*settled\s*&&\s*typeof onProgress\s*===\s*['"]function['"]/);
assert.match(runtime, /finally\s*\{\s*settled\s*=\s*true;/);
assert.match(html, /if\s*\(preparationSettled\)\s*return;/);
assert.match(html, /catch\(error\)\s*\{\s*preparationSettled\s*=\s*true;/);
assert.match(workflow, /run:\s*npm run test:sally-e5-runtime/);
assert.match(workflow, /run:\s*npm run test:sally-e5-worker/);
assert.match(workflow, /refs\/heads\/fix\/sally-e5-wasm-alias-and-progress-guard/);
const start = html.indexOf('async function sallyPrepareE5ModelRun(options={}){');
const end = html.indexOf('\nasync function sallyRunE5DemoSearch()', start);
assert.ok(start >= 0 && end > start);
const source = html.slice(start, end);
function el(text=''){return {textContent:text,disabled:false,style:{},attributes:{},parentElement:{attributes:{},setAttribute(n,v){this.attributes[n]=String(v);}},setAttribute(n,v){this.attributes[n]=String(v);},removeAttribute(n){delete this.attributes[n];}};}
async function testLateProgressCannotMaskPreparationError(){
 const elements={
  sallyE5PrepareBtn:el('Prepare offline model'),sallyE5Status:el('Not ready'),
  sallyE5ProgressText:el('0%'),sallyE5NetworkStatus:el('Diagnostics'),
  sallyE5ProgressFill:el(''),sallyE5SearchBtn:el('Search'),sallyE5Query:el('')
 };
 let saved=null;
 const sandbox={
  window:{SalaryProOfflineSallyReady:false},
  document:{documentElement:{lang:'en'},getElementById(id){return elements[id]||null;}},
  navigator:{storage:{estimate:async()=>({quota:1024*1024*1024,usage:0})}},
  sallyFormatE5Bytes:n=>String(n)+' B',
  sallySetStatus(){},
  sallyGetE5Runtime:async()=>({prepare(callback){saved=callback;callback({status:'progress_total',progress:12.6});return Promise.reject(new Error('Unsupported device: "wasm".'));}}),
  setInterval:()=>1,clearInterval(){},Date,Math,Number,String,Promise
 };
 vm.createContext(sandbox);
 vm.runInContext(source,sandbox,{filename:'www/index.html#sallyPrepareE5ModelRun'});
 await sandbox.sallyPrepareE5ModelRun({automatic:true});
 const status=elements.sallyE5Status.textContent;
 const progress=elements.sallyE5ProgressText.textContent;
 assert.match(status,/NOT READY.*Unsupported device/i);
 assert.equal(progress,'Setup incomplete.');
 saved({status:'progress_total',progress:12.6});
 saved({status:'done',file:'tokenizer.json'});
 assert.equal(elements.sallyE5Status.textContent,status);
 assert.equal(elements.sallyE5ProgressText.textContent,progress);
 assert.equal(elements.sallyE5ProgressFill.style.width,'12.6%');
 assert.equal(elements.sallyE5PrepareBtn.disabled,false);
}
(async()=>{await testLateProgressCannotMaskPreparationError();console.log('PASS WASM alias wiring, no global ORT conflict, and late progress error precedence.');})().catch(e=>{console.error(e);process.exitCode=1;});
