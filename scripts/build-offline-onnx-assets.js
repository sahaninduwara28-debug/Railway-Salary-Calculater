'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const VERSION = '1.31.1';

if (pkg.devDependencies?.['onnxruntime-web'] !== VERSION) {
  throw new Error('Expected onnxruntime-web@' + VERSION + ' as an exact devDependency.');
}

const packageRoot = path.join(root, 'node_modules', 'onnxruntime-web');
const distRoot = path.join(packageRoot, 'dist');
const outputRoot = path.join(root, 'www', 'onnx');
const required = [
  ['ort-wasm-simd-threaded.mjs', 10000],
  ['ort-wasm-simd-threaded.wasm', 8 * 1024 * 1024]
];

for (const [file, minimumBytes] of required) {
  const source = path.join(distRoot, file);
  if (!fs.existsSync(source)) throw new Error('Missing ONNX Runtime Web asset: ' + source);
  if (fs.statSync(source).size < minimumBytes) {
    throw new Error('ONNX Runtime Web asset is incomplete: ' + file);
  }
}

const licenseSource = path.join(root, 'licenses', 'MIT-ONNXRuntime.txt');
const wasmEntry = path.join(packageRoot, 'dist', 'ort.wasm.min.mjs');
if (!fs.existsSync(wasmEntry) || fs.statSync(wasmEntry).size < 10000) {
  throw new Error('The WASM-only JavaScript entry point is required: ' + wasmEntry);
}

if (!fs.existsSync(licenseSource)) {
  throw new Error('The checked-in Microsoft ONNX Runtime MIT license file is missing.');
}

const fixturePath = path.join(root, 'scripts', 'fixtures', 'sally-identity-smoke.onnx.b64');
if (!fs.existsSync(fixturePath)) throw new Error('The local synthetic ONNX smoke fixture is missing.');
const fixture = Buffer.from(fs.readFileSync(fixturePath, 'utf8').replace(/\s+/g, ''), 'base64');
if (fixture.length < 50 || fixture.length > 4096) {
  throw new Error('The synthetic ONNX fixture has an unexpected size.');
}

fs.rmSync(outputRoot, { recursive: true, force: true });
fs.mkdirSync(outputRoot, { recursive: true });

let totalBytes = 0;
for (const [file] of required) {
  const source = path.join(distRoot, file);
  const destination = path.join(outputRoot, file);
  fs.copyFileSync(source, destination);
  totalBytes += fs.statSync(destination).size;
}

fs.writeFileSync(path.join(outputRoot, 'identity-smoke.onnx'), fixture);
totalBytes += fixture.length;
fs.copyFileSync(licenseSource, path.join(outputRoot, 'LICENSE.txt'));

const notice = [
  'Salary Pro Ultimate — local ONNX Runtime Web smoke-test assets',
  '',
  'onnxruntime-web ' + VERSION + ' — MIT License (LICENSE.txt)',
  'The WASM-only package entry is used with explicit local .mjs and .wasm paths.',
  'The WASM CPU execution provider is used with numThreads=1.',
  'The included identity-smoke.onnx model is a tiny synthetic Identity graph',
  'created for local runtime validation; it contains no user or Railway data.',
  '',
  'The ONNX Runtime JavaScript loader is bundled separately as',
  'www/sally-onnx-runtime.js during the app build.'
].join('\n') + '\n';
fs.writeFileSync(path.join(outputRoot, 'NOTICE.txt'), notice, 'utf8');

console.log('Built local ONNX Runtime Web ' + VERSION + ' CPU/WASM assets.');
console.log('Copied ' + required.length + ' runtime assets and a synthetic model (' +
  (totalBytes / 1048576).toFixed(2) + ' MiB total).');
