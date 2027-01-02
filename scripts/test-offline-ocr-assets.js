'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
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

assert.ok(html.includes('async function preprocessPaysheetImageForOcr(dataUrl)'),
  'Paysheet photos must be locally upscaled and contrast-normalized before recognition.');
assert.ok(html.includes('const targetMax=2200') && html.includes('Math.min(3,targetMax/sourceMax)'),
  'High-resolution paysheet photos must be downscaled to a bounded OCR size for speed and memory safety.');
assert.ok(html.includes('const tileColumns=8,tileRows=8'),
  'Paysheet image preprocessing must use local contrast equalization for faint printed rows.');
assert.ok(html.includes('const clipLimit=Math.max(1,Math.floor(tilePixels/256*2.0))'),
  'Adaptive image enhancement must limit histogram clipping rather than over-amplifying noise.');
assert.ok(html.includes('const derivedNotes=[]') && html.includes('parsed.otDerived') && html.includes('parsed.dedDerived'),
  'OCR must tell the user when OT or deductions were calculated from paysheet totals.');
assert.ok(html.includes("tessedit_pageseg_mode:'6'"),
  'Paysheet OCR must use a consistent text-block page segmentation mode.');
assert.ok(html.includes("preserve_interword_spaces:'1'"),
  'Paysheet OCR must preserve spacing between table columns where possible.');
assert.ok(html.includes('worker.recognize(preparedImageData)'),
  'Tesseract must recognize the locally preprocessed image.');
assert.ok(html.includes('window.SalaryPaysheetParser.parse(text)'),
  'The app must call its shared offline Railway paysheet parser.');
assert.ok(html.includes("const missingEarnings=requiredEarnings.filter(key=>values[key]===null)"),
  'Saving must be blocked when a core earnings amount is missing.');
assert.ok(html.includes("if(values.net===null)"),
  'Saving must be blocked when Net salary has not been confirmed.');
assert.ok(html.includes('paysheetConfirmReview'),
  'Saving must require an explicit human review confirmation.');
assert.ok(html.includes('userConfirmedAmounts:true'),
  'Saved paysheet records must retain the user-confirmation marker.');
assert.ok(html.includes('The totals do not balance.') && html.includes('will not store an unreconciled paysheet'),
  'Gross pay, total deductions and net salary must be a hard save gate, not an overrideable warning.');
assert.ok(html.includes("const requiredEarnings=['basic','cola','inc','ot','bata']"),
  'All core earnings rows must be checked before saving.');
assert.ok(html.includes('const tolerance=0.02;'), 'Paysheet save reconciliation must allow at most two cents of rounding difference.');
assert.ok(html.includes('The earnings do not balance.'),
  'Core earnings must reconcile to the printed From Pay amount before saving.');
assert.ok(html.includes('for="ps_ded">Total deductions'),
  'The deductions field must be labelled as the paysheet total, not other deductions.');

// Execute the same pure parser module used by the browser app.
const parserPath = path.join(root, 'www', 'paysheet-ocr-parser.js');
assert.ok(fs.existsSync(parserPath), 'The shared paysheet parser must be packaged with the app.');
const parser = require(parserPath);
assert.equal(typeof parser.parse, 'function', 'The paysheet parser must expose a pure parse function.');
assert.ok(html.includes('<script src="./paysheet-ocr-parser.js"></script>'),
  'The shared paysheet parser must load before the app code.');
assert.ok(sw.includes("'./paysheet-ocr-parser.js'"),
  'The shared paysheet parser must be included in the offline app shell.');

const railwayPaysheetFixture = [
  'DEPARTMENT OF RAILWAYS PAY REPORT FOR OCTOBER 2026',
  'EARNINGS',
  'Basic 45,000.00',
  'Language AId 100.00',
  '€.0.b 15,000.00',
  'Incentive 3,000.00',
  'Travelling 500.00',
  'OT 1.25 / 1.0 8,000.00',
  'OT 1.5 31,000.00',
  'From Pay 103,600.00',
  'DEDUCTIONS',
  'Tot.Ded. 250,000.00',
  'N.I.PAY 78,600.00',
  'OT Hrs 45.50 PH Days 146.50',
  'PrevBal, Fest Adv. Instlm, Intrst 5625.00 1875.00 0.00'
].join('\n');
const parsed = parser.parse(railwayPaysheetFixture);
const extractorDeclarations = html.match(/function\s+extractPaysheetValues\s*\(/g) || [];
assert.equal(extractorDeclarations.length, 1,
  'The app must define exactly one paysheet extractor; later duplicate declarations can override the tested implementation.');
assert.ok(!/\bparsePaysheetText\s*\(/.test(html),
  'The app must not call the removed/undefined parsePaysheetText function.');

// Execute the exact browser extractor source with a lightweight DOM. This
// catches runtime errors that parser-only unit tests cannot detect.
const extractorStart = html.indexOf('function paysheetFormatAmount(value){');
const extractorEnd = html.indexOf('\nasync function savePaysheet()', extractorStart);
assert.ok(extractorStart >= 0 && extractorEnd > extractorStart,
  'The single paysheet extractor must be present before savePaysheet().');
const extractionFields = Object.create(null);
const extractorSandbox = vm.createContext({
  window: { SalaryPaysheetParser: parser },
  document: {
    getElementById(id) {
      return extractionFields[id] || (extractionFields[id] = { value: '' });
    }
  },
  paysheetLastParse: null,
  lang: 'en'
});
vm.runInContext(html.slice(extractorStart, extractorEnd), extractorSandbox);
const extractedValues = vm.runInContext(
  'extractPaysheetValues(' + JSON.stringify(railwayPaysheetFixture) + ')',
  extractorSandbox
);
assert.equal(extractedValues.basic, 45000, 'App extraction must populate Basic from the shared parser.');
assert.equal(extractedValues.ot, 39000, 'App extraction must preserve the OT amount that OCR actually read.');
assert.equal(extractedValues.bata, 600, 'App extraction must populate combined allowances.');
assert.equal(extractionFields.ps_basic.value, '45000', 'Basic must be written into the actual salary input.');
assert.equal(extractionFields.ps_ot.value, '39000', 'The actual OT field must preserve the OCR reading rather than an inferred replacement.');
assert.equal(extractionFields.ps_bata.value, '600', 'Allowances must be written into the actual salary input.');
assert.equal(extractionFields.ps_ded.value, '250000', 'The actual deductions field must preserve the OCR reading rather than an inferred replacement.');
assert.equal(extractionFields.ps_net.value, '78600', 'Net salary must be written into the actual salary input.');
assert.equal(extractionFields.ps_month.value, '2026-10', 'Paysheet month must be written into the actual month input.');
assert.equal(extractorSandbox.paysheetLastParse.basic, 45000,
  'The app must retain the most recently parsed paysheet result.');
assert.equal(parsed.month, '2026-10', 'Paysheet month must come from the printed pay-period header.');
assert.equal(parsed.basic, 45000, 'Basic salary must be read from the Basic row.');
assert.equal(parsed.cola, 15000, 'C.O.L. without a final A and common OCR substitutions must be recognized.');
assert.equal(parsed.inc, 3000, 'Incentive must be read from the Incentive row.');
assert.equal(parsed.bata, 600, 'Language and travelling allowances must both map into the allowance field.');
assert.equal(parsed.ot, 39000, 'An OCR-read OT total must be preserved even when Gross Pay suggests a different amount.');
assert.equal(parsed.otDerived, false, 'A present OCR OT amount must not be relabelled as a derived value.');
assert.equal(parsed.otMismatch, true, 'An OT conflict with the Gross Pay remainder must be flagged.');
assert.equal(parsed.otExpected, 40000, 'The Gross Pay remainder must be retained only as a separate cross-check.');
assert.equal(parsed.ded, 250000, 'An OCR-read Total Deductions value must be preserved without arithmetic replacement.');
assert.equal(parsed.dedDerived, false, 'A present OCR deductions amount must not be relabelled as a derived value.');
assert.equal(parsed.dedMismatch, true, 'A deduction conflict with Gross Pay minus Net Pay must be flagged.');
assert.equal(parsed.dedExpected, 25000, 'The Gross-minus-Net remainder must be retained only as a separate cross-check.');
assert.equal(parsed.net, 78600, 'N.I.PAY must map to net salary.');
assert.equal(parsed.gross, 103600, 'From Pay must be retained for arithmetic validation.');
assert.equal(parsed.epf, null, 'An absent EPF row must remain blank rather than being guessed.');
assert.equal(Number((parsed.gross - parsed.dedExpected).toFixed(2)), parsed.net,
  'Fixture gross minus the deduction cross-check must reconcile to net pay.');

const observedRailwayOcrFixture = [
  'DEPARTMENT OF RAILWAYS PAY REPORT FOR MON : OCTOBER 2026',
  'EARNINGS',
  "'Basic : 48,898.00 1",
  '= i Language All. : 150.00 i',
  'ae By oR : 117,800.00 : (c)',
  'i 1 : 1',
  'a \\ Incentive y 3,487.50 H',
  '= ! Travelling 3 700.00 \\',
  '— Vie BF 103570 OB Tana. 51 J (R)',
  '= OI 1.5 : 38,009.42 i',
  '—0 | Gross Pay : 119,292.43 \\ @',
  'LBUE DOUCET O INS',
  'W & OP : 3,911.84',
  'D.D.S : 589.00',
  'Electricity : 489.93',
  'Fest Adv. : 1,875.00',
  'Dist.Loan : 2,776.06',
  '| Tot.Ded. : 31,377 183 ! (4)',
  'B/F:0.00 PAID: 87914.60 C/R:0.00',
  'PrevBal, Fest Adv. Instlm,Intrst 5625.00 1875.00 0.00',
  'OT Hrs: 45.50 PH Days:146.50'
].join('\n');
const observedParsed = parser.parse(observedRailwayOcrFixture);
assert.equal(observedParsed.basic, 48898, 'Observed Railway OCR must read Basic salary.');
assert.equal(observedParsed.cola, 17800, 'Observed Railway OCR must recover the C.O.L. amount from the earnings-row position and correct the extra OCR digit.');
assert.equal(observedParsed.colaCorrected, true, 'A C.O.L. numeric correction must be surfaced for human verification.');
assert.equal(observedParsed.inc, 3487.5, 'Observed Railway OCR must read Incentive.');
assert.equal(observedParsed.bata, 850, 'Observed Railway OCR must sum only Language and Travelling allowances.');
assert.equal(parser.parse('EARNINGS\nLanguage All. : 150.00\nTravelling 3 700.00\nGross Pay 119292.43').bata, 850, 'A stray OCR column digit before Travelling must not be merged into the rupee amount.');
assert.equal(parser.parse('EARNINGS\nLanguage All. : 150.00\nTravelling 3,700.00\nGross Pay 119292.43').bata, 3850, 'Comma-grouped legitimate allowance amounts must remain intact.');

assert.equal(observedParsed.ot, 38009.42, 'Observed Railway OCR must preserve the OT amount it actually read.');
assert.equal(observedParsed.otDerived, false, 'A read OT amount must not be marked as inferred.');
assert.equal(observedParsed.otMismatch, true, 'The observed OT/Gross mismatch must be explicitly flagged.');
assert.equal(observedParsed.otExpected, 48256.93, 'The gross-derived OT cross-check must remain available separately.');
assert.equal(observedParsed.ded, 31377183, 'Observed Railway OCR must preserve the malformed numeric value it actually read from the printed row.');
assert.equal(observedParsed.dedDerived, false, 'A read deductions amount must not be marked as inferred.');
assert.equal(observedParsed.dedMismatch, true, 'The observed deduction/Gross-Net mismatch must be explicitly flagged.');
assert.equal(observedParsed.dedExpected, 31377.83, 'The Gross-minus-Net deduction cross-check must remain separate.');
assert.equal(observedParsed.net, 87914.6, 'Observed Railway OCR must use the amount after PAID, not the trailing C/R balance.');
assert.equal(observedParsed.gross, 119292.43, 'Observed Railway OCR must read Gross Pay.');
assert.equal(observedParsed.month, '2026-10', 'Observed Railway OCR must read the pay period.');
assert.equal(Number((observedParsed.basic + observedParsed.cola + observedParsed.inc + observedParsed.otExpected + observedParsed.bata).toFixed(2)), observedParsed.gross,
  'Observed Railway earnings must reconcile to Gross Pay.');
assert.equal(Number((observedParsed.gross - observedParsed.dedExpected).toFixed(2)), observedParsed.net,
  'Observed Railway Gross minus the deduction cross-check must reconcile to Net Pay.');
const observedFields = vm.runInContext(
  'extractPaysheetValues(' + JSON.stringify(observedRailwayOcrFixture) + ')',
  extractorSandbox
);
assert.equal(observedFields.cola, 17800, 'The real-slip parser result must populate the C.O.L. form field.');
assert.equal(observedFields.ot, 38009.42, 'The real-slip parser result must preserve the OCR OT field value.');
assert.equal(observedFields.bata, 850, 'The real-slip parser result must populate the allowance form field.');
assert.equal(extractionFields.ps_ded.value, '31377183', 'The real-slip parser result must preserve the OCR deductions field value for manual review.');
assert.equal(extractionFields.ps_net.value, '87914.6', 'The real-slip parser result must populate the net salary field.');



assert.ok(html.includes('<dialog id="paysheetViewDialog"'), 'Saved paysheets must open in a dedicated modal popup.');
for (const id of ['paysheetViewTitle','paysheetViewSubtitle','psViewNet','psViewGross','psViewDeductions','psViewBasic','psViewCola','psViewIncentive','psViewOt','psViewBata','psViewEpf','psViewAppNet','psViewDifference','psViewOcrText']) {
  assert.ok(html.includes('id="' + id + '"'), 'Read-only paysheet popup must contain ' + id + '.');
}
const viewStart = html.indexOf('function viewPaysheet(m){');
const viewEnd = html.indexOf('async function removePaysheet', viewStart);
assert.ok(viewStart >= 0 && viewEnd > viewStart, 'Saved paysheet View handler must be present and testable.');
const viewSource = html.slice(viewStart, viewEnd);
assert.ok(!/getElementById\\(['"]ps_(?:month|basic|cola|inc|ot|bata|epf|ded|net)['"]\\)/.test(viewSource),
  'View must not refill or modify the paysheet edit form.');
assert.ok(!viewSource.includes('scrollIntoView') && !viewSource.includes('.focus('),
  'View must not navigate to or focus the edit form.');
const viewFields = Object.create(null);
let dialogOpened = false;
const savedViewRecord = {
  month: '2026-10',
  gross: 119292.43,
  values: { basic: 48898, cola: 17800, inc: 3487.5, ot: 48256.93, bata: 850, epf: null, ded: 31377.83, net: 87914.6 },
  text: 'Original recognized paysheet text'
};
const viewSandbox = vm.createContext({
  state: { paysheets: [savedViewRecord] },
  calc(month) { assert.equal(month, '2026-10'); return { net: 90000 }; },
  document: {
    getElementById(id) {
      if (!viewFields[id]) {
        viewFields[id] = { textContent: '' };
        if (id === 'paysheetViewDialog') viewFields[id].showModal = () => { dialogOpened = true; };
      }
      return viewFields[id];
    }
  },
  alert(message) { viewSandbox.lastAlert = message; }
});
vm.runInContext(viewSource, viewSandbox);
assert.equal(vm.runInContext("viewPaysheet('2026-10')", viewSandbox), true,
  'View must open the selected saved paysheet popup.');
assert.equal(dialogOpened, true, 'View must open the modal dialog.');
assert.equal(viewFields.paysheetViewSubtitle.textContent, '2026-10', 'Popup must show the saved month.');
assert.equal(viewFields.psViewNet.textContent, 'Rs. 87,914.60', 'Popup must show Net salary to two decimal places.');
assert.equal(viewFields.psViewGross.textContent, 'Rs. 119,292.43', 'Popup must show Gross Pay.');
assert.equal(viewFields.psViewDeductions.textContent, 'Rs. 31,377.83', 'Popup must show Total deductions.');
assert.equal(viewFields.psViewBasic.textContent, 'Rs. 48,898.00', 'Popup must show Basic salary.');
assert.equal(viewFields.psViewCola.textContent, 'Rs. 17,800.00', 'Popup must show COLA.');
assert.equal(viewFields.psViewIncentive.textContent, 'Rs. 3,487.50', 'Popup must show Incentive.');
assert.equal(viewFields.psViewOt.textContent, 'Rs. 48,256.93', 'Popup must show OT pay.');
assert.equal(viewFields.psViewBata.textContent, 'Rs. 850.00', 'Popup must show Bata / allowances.');
assert.equal(viewFields.psViewEpf.textContent, '—', 'Missing EPF must be shown as unavailable, not guessed.');
assert.equal(viewFields.psViewAppNet.textContent, 'Rs. 90,000.00', 'Popup must show app calculated Net.');
assert.equal(viewFields.psViewDifference.textContent, 'Rs. 2,085.40', 'Popup must show app-minus-paysheet difference.');
assert.equal(viewFields.psViewOcrText.textContent, 'Original recognized paysheet text', 'Popup must show the saved OCR text safely as text.');
assert.equal(viewFields.ps_basic, undefined, 'View must not write into the Basic salary form input.');
assert.equal(vm.runInContext("viewPaysheet('2026-11')", viewSandbox), false,
  'View must safely handle a missing saved month.');

const incomplete = parser.parse('EARNINGS\nOT Hrs 45.50\nDEDUCTIONS\nW & OP 3,411.84');
assert.equal(incomplete.basic, null, 'Missing salary rows must remain null.');
assert.equal(incomplete.net, null, 'Missing Net Pay must remain null.');
assert.equal(incomplete.ot, null, 'OT hours must not be mistaken for OT payment.');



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
assert.ok(html.includes('worker.recognize(preparedImageData)'),
  'Tesseract Worker must receive the enhanced data URL rather than the native File object.'); 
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
assert.ok(sw.includes('salary-pro-v3-6-shell-69-build-1515-phase2d-incremental-language'), 'Service Worker cache must be rotated for Build #1317.');
assert.ok(sw.includes('sally-e5-worker.js'), 'E5 Worker is included in the versioned runtime cache route.');

console.log('PASS: Tesseract.js, Worker, LSTM core variants and English model are bundled locally.');
console.log('PASS: OCR runs on-device with local worker/core/language paths and no OCR CDN request.');
console.log('PASS: large OCR files are cached on first use, not during initial app-shell installation.');
console.log('OCR runtime assets total: ' + (totalBytes / 1048576).toFixed(2) + ' MiB.');