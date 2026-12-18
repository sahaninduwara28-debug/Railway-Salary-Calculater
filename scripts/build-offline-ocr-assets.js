'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const expected = {
  'tesseract.js': '5.1.1',
  '@tesseract.js-data/eng': '1.0.0'
};

for (const [name, version] of Object.entries(expected)) {
  const declared = packageJson.devDependencies?.[name];
  if (declared !== version) {
    throw new Error(`Expected ${name}@${version} in devDependencies; found ${declared || 'missing'}.`);
  }
}

const tesseractRoot = path.join(root, 'node_modules', 'tesseract.js');
const coreRoot = path.join(root, 'node_modules', 'tesseract.js-core');
const englishRoot = path.join(root, 'node_modules', '@tesseract.js-data', 'eng');
const tesseractPackage = JSON.parse(fs.readFileSync(path.join(tesseractRoot, 'package.json'), 'utf8'));
const corePackage = JSON.parse(fs.readFileSync(path.join(coreRoot, 'package.json'), 'utf8'));
const englishPackage = JSON.parse(fs.readFileSync(path.join(englishRoot, 'package.json'), 'utf8'));
if (tesseractPackage.version !== '5.1.1' || tesseractPackage.license !== 'Apache-2.0') {
  throw new Error('Expected tesseract.js 5.1.1 under Apache-2.0.');
}
if (corePackage.version !== '5.1.1' || corePackage.license !== 'Apache-2.0') {
  throw new Error('Expected tesseract.js-core 5.1.1 under Apache-2.0.');
}
if (englishPackage.version !== '1.0.0' || englishPackage.license !== 'MIT') {
  throw new Error('Expected @tesseract.js-data/eng 1.0.0 under MIT.');
}

const outRoot = path.join(root, 'www', 'ocr');
const coreOut = path.join(outRoot, 'core');
const langOut = path.join(outRoot, 'lang');
fs.rmSync(outRoot, { recursive: true, force: true });
fs.mkdirSync(coreOut, { recursive: true });
fs.mkdirSync(langOut, { recursive: true });

const assets = [
  [path.join(tesseractRoot, 'dist', 'tesseract.min.js'), path.join(outRoot, 'tesseract.min.js'), 20000],
  [path.join(tesseractRoot, 'dist', 'worker.min.js'), path.join(outRoot, 'worker.min.js'), 10000],
  [path.join(coreRoot, 'tesseract-core-lstm.wasm.js'), path.join(coreOut, 'tesseract-core-lstm.wasm.js'), 1000000],
  [path.join(coreRoot, 'tesseract-core-simd-lstm.wasm.js'), path.join(coreOut, 'tesseract-core-simd-lstm.wasm.js'), 1000000],
  [path.join(englishRoot, '4.0.0_best_int', 'eng.traineddata.gz'), path.join(langOut, 'eng.traineddata.gz'), 500000]
];

let totalBytes = 0;
for (const [source, destination, minimumBytes] of assets) {
  if (!fs.existsSync(source)) throw new Error('Required offline OCR source asset is missing: ' + source);
  const size = fs.statSync(source).size;
  if (size < minimumBytes) throw new Error('Offline OCR asset appears incomplete: ' + source);
  fs.copyFileSync(source, destination);
  totalBytes += size;
}

const notices = [
  'Salary Pro Ultimate — bundled offline paysheet OCR assets',
  '',
  'tesseract.js 5.1.1 — Apache-2.0 (LICENSE-Apache-2.0.txt)',
  'tesseract.js-core 5.1.1 — Apache-2.0 (LICENSE-Apache-2.0.txt)',
  'English model data from tessdata_best — Apache-2.0 (LICENSE-Apache-2.0.txt)',
  '@tesseract.js-data/eng 1.0.0 package — MIT (LICENSE-MIT-Eng-Training-Data.txt)',
  '',
  'The OCR engine is configured for English LSTM-only recognition.',
  'The selected paysheet image is processed locally by the app.'
].join('\n') + '\n';
fs.writeFileSync(path.join(outRoot, 'NOTICE.txt'), notices, 'utf8');

const licenseFiles = [
  [path.join(root, 'licenses', 'Apache-2.0.txt'), path.join(outRoot, 'LICENSE-Apache-2.0.txt')],
  [path.join(root, 'licenses', 'MIT-Eng-Training-Data.txt'), path.join(outRoot, 'LICENSE-MIT-Eng-Training-Data.txt')]
];
for (const [source, destination] of licenseFiles) {
  if (!fs.existsSync(source)) throw new Error('Required OCR license source is missing: ' + source);
  fs.copyFileSync(source, destination);
}

console.log('Built local Tesseract.js 5.1.1 English LSTM OCR assets.');
console.log('Copied ' + assets.length + ' runtime files; total ' + (totalBytes / 1048576).toFixed(2) + ' MiB.');
