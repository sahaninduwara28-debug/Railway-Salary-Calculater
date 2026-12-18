'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'www', 'sw.js'), 'utf8');
const ocrRoot = path.join(root, 'www', 'ocr');

assert.equal(packageJson.devDependencies['tesseract.js'], '5.1.1');
assert.equal(packageJson.devDependencies['@tesseract.js-data/eng'], '1.0.0');

const required = [
  ['tesseract.min.js', 20000],
  ['worker.min.js', 10000],
  ['core/tesseract-core-lstm.wasm.js', 1000000],
  ['core/tesseract-core-simd-lstm.wasm.js', 1000000],
  ['lang/eng.traineddata.gz', 500000],
  ['NOTICE.txt', 100],
  ['LICENSE-Apache-2.0.txt', 10000],
  ['LICENSE-MIT-Eng-Training-Data.txt', 1000]
];
let totalBytes = 0;
for (const [relative, minimum] of required) {
  const file = path.join(ocrRoot, relative);
  assert.ok(fs.existsSync(file), 'Missing local OCR asset: ' + relative);
  const size = fs.statSync(file).size;
  assert.ok(size >= minimum, 'Local OCR asset appears incomplete: ' + relative);
  totalBytes += size;
}

assert.ok(html.includes("new URL('./ocr/tesseract.min.js'"), 'App must load its local Tesseract runtime.');
assert.ok(html.includes("new URL('./ocr/worker.min.js'"), 'App must use its local Worker.');
assert.ok(html.includes("new URL('./ocr/core'"), 'App must use its local WebAssembly core.');
assert.ok(html.includes("new URL('./ocr/lang'"), 'App must use its local English language data.');
assert.ok(html.includes("langPath:new URL('./ocr/lang',document.baseURI).href"), 'Local trained-data directory must not end in a slash.');
assert.ok(html.includes("corePath:new URL('./ocr/core',document.baseURI).href"), 'Local core directory must be configured as a directory path.');
const notice = fs.readFileSync(path.join(ocrRoot, 'NOTICE.txt'), 'utf8');
assert.ok(notice.includes('tesseract.js 5.1.1'), 'OCR notice must identify the Tesseract.js version.');
assert.ok(notice.includes('@tesseract.js-data/eng 1.0.0'), 'OCR notice must identify the bundled trained-data package.');
assert.ok(notice.includes('tessdata_best'), 'OCR notice must identify the upstream model source.');
assert.ok(notice.includes('LICENSE-Apache-2.0.txt'), 'OCR notice must reference the Apache license.');
assert.ok(notice.includes('LICENSE-MIT-Eng-Training-Data.txt'), 'OCR notice must reference the MIT license.');
assert.ok(notice.includes('\n'), 'OCR notice must be written with separate readable lines.');
assert.ok(fs.readFileSync(path.join(ocrRoot, 'LICENSE-Apache-2.0.txt'), 'utf8').includes('Apache License'),
  'Apache license text must be included.');
assert.ok(fs.readFileSync(path.join(ocrRoot, 'LICENSE-MIT-Eng-Training-Data.txt'), 'utf8').includes('MIT License'),
  'MIT license text must be included.');
assert.ok(html.includes("createWorker('eng',1"), 'OCR must explicitly use the English LSTM-only engine.');
assert.ok(html.includes('gzip:!androidApk'), 'Android APK must request the uncompressed .traineddata asset while Web requests .traineddata.gz.');
assert.ok(html.includes("cacheMethod:'none'"), 'Bundled offline OCR must not depend on a stale IndexedDB language cache.');
assert.ok(html.includes('errorHandler:error=>'), 'OCR worker startup errors must be surfaced instead of leaving the scan waiting silently.');
assert.ok(html.includes('workerBlobURL:false'), 'OCR Worker must load from a same-origin local file.');
assert.ok(!html.includes('cdn.jsdelivr.net/npm/tesseract.js'), 'No Tesseract runtime CDN may remain.');
assert.ok(!html.includes('Tesseract.recognize('), 'The old CDN-default convenience call must be removed.');
assert.ok(html.includes('Verify values before saving.'), 'OCR values must remain user-verified before saving.');

const galleryPicker = html.match(/<input id="paysheetGalleryFile"[^>]*>/)?.[0] || '';
const cameraPicker = html.match(/<input id="paysheetCameraFile"[^>]*>/)?.[0] || '';
assert.ok(galleryPicker, 'Paysheet OCR must provide a separate Gallery / Files picker.');
assert.ok(galleryPicker.includes('type="file"') && galleryPicker.includes('accept="image/*"'),
  'Gallery / Files picker must accept image files.');
assert.ok(!/\bcapture(?:=|\s|>)/.test(galleryPicker),
  'Gallery / Files picker must not force the Android camera capture intent.');
assert.ok(cameraPicker.includes('type="file"') && cameraPicker.includes('accept="image/*"') && cameraPicker.includes('capture="environment"'),
  'Paysheet OCR must keep a separate rear-camera capture picker.');
assert.ok(html.includes("getElementById('paysheetGalleryFile').click()"),
  'Gallery / Files button must open the gallery picker.');
assert.ok(html.includes("getElementById('paysheetCameraFile').click()"),
  'Camera button must open the camera picker.');
assert.ok(html.includes('const file=paysheetSelectedFile;'),
  'OCR scanning must process the image selected from either picker.');
assert.ok(html.includes('function readPaysheetImageAsDataUrl(file)'),
  'Selected image files must be converted to a data URL on the page thread before OCR.'); 
assert.ok(html.includes('reader.readAsDataURL(file)'),
  'Android-compatible OCR input must be prepared as a Base64 data URL.'); 
assert.ok(html.includes('worker.recognize(imageData)'),
  'Tesseract Worker must receive the prepared data URL rather than the native File object.'); 
assert.ok(!html.includes('worker.recognize(file)'),
  'OCR must not pass the Android Photo Picker File object into the Worker.'); 
const selectionHandlerStart = html.indexOf('function handlePaysheetFileSelection(event)');
const selectionHandlerEnd = html.indexOf('function setPaysheetOcrStatus', selectionHandlerStart);
const selectionHandler = html.slice(selectionHandlerStart, selectionHandlerEnd);
const conversionHandlerStart = selectionHandler.indexOf('paysheetSelectedImagePromise=selectionPromise.then(dataUrl=>');
const conversionComplete = selectionHandler.indexOf('paysheetSelectedImageData=dataUrl;', conversionHandlerStart);
const inputClearAfterConversion = selectionHandler.indexOf("if(input)input.value='';", conversionHandlerStart);
assert.ok(conversionHandlerStart >= 0 && conversionComplete > conversionHandlerStart && inputClearAfterConversion > conversionComplete,
  'Native file input must stay selected until page-thread image conversion succeeds.');

const shellStart = sw.indexOf('const APP_SHELL = [');
const shellEnd = sw.indexOf('];', shellStart);
const appShell = sw.slice(shellStart, shellEnd);
assert.ok(!appShell.includes('./ocr/'), 'Large OCR assets must not block the initial app-shell precache.');
for (const relative of [
  './ocr/tesseract.min.js',
  './ocr/worker.min.js',
  './ocr/core/tesseract-core-lstm.wasm.js',
  './ocr/core/tesseract-core-simd-lstm.wasm.js',
  './ocr/lang/eng.traineddata.gz'
]) {
  assert.ok(sw.includes(relative), 'Service Worker must know the OCR asset path: ' + relative);
}
assert.ok(sw.includes('OCR_CACHE_NAME'), 'Service Worker must use a separate on-demand OCR cache.');
assert.ok(sw.includes('OCR_ASSET_PATHS.has(url.pathname)'), 'Service Worker must cache OCR assets on demand.');
assert.ok(sw.includes('salary-pro-v3-6-shell-34-offline-ocr-phase2-build987'), 'Service Worker cache version must be advanced.');

console.log('PASS: Tesseract.js, Worker, LSTM core variants and English model are bundled locally.');
console.log('PASS: OCR runs on-device with local worker/core/language paths and no OCR CDN request.');
console.log('PASS: large OCR files are cached on first use, not during initial app-shell installation.');
console.log('OCR runtime assets total: ' + (totalBytes / 1048576).toFixed(2) + ' MiB.');
