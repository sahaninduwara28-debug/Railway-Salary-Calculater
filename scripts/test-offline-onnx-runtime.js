'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'www', 'sw.js'), 'utf8');
const runtimeSource = fs.readFileSync(path.join(root, 'src', 'sally-onnx-runtime.js'), 'utf8');
const runtimeBundle = path.join(root, 'www', 'sally-onnx-runtime.js');
const assetRoot = path.join(root, 'www', 'onnx');

assert.equal(pkg.devDependencies['onnxruntime-web'], '1.31.1');

const files = [
  ['ort-wasm-simd-threaded.mjs', 10000],
  ['ort-wasm-simd-threaded.wasm', 8 * 1024 * 1024],
  ['identity-smoke.onnx', 50],
  ['LICENSE.txt', 1000],
  ['NOTICE.txt', 100]
];
for (const [name, minimum] of files) {
  const file = path.join(assetRoot, name);
  assert.ok(fs.existsSync(file), 'Missing local ONNX asset: ' + name);
  assert.ok(fs.statSync(file).size >= minimum, 'ONNX asset appears incomplete: ' + name);
}
assert.ok(fs.existsSync(runtimeBundle), 'The browser runtime bundle must be generated.');
assert.ok(fs.readFileSync(path.join(assetRoot, 'LICENSE.txt'), 'utf8').includes('MIT License'));

assert.ok(html.includes('<script src="./sally-onnx-runtime.js"></script>'));
assert.ok(html.includes('id="sallyOnnxRuntimeCard"'));
assert.ok(html.includes('function sallyCheckOnnxRuntime()'));
assert.ok(html.includes("window.SalaryProOnnxRuntime"));
assert.ok(sw.includes("'./sally-onnx-runtime.js'"));
assert.ok(sw.includes("'./onnx/ort-wasm-simd-threaded.mjs'"));
assert.ok(sw.includes("'./onnx/ort-wasm-simd-threaded.wasm'"));
assert.ok(sw.includes("const ONNX_CACHE_NAME = 'salary-pro-onnx-runtime-v1.31.1'"));
assert.ok(sw.includes("if (ONNX_ASSET_PATHS.has(url.pathname))"));
assert.ok(sw.includes("ONNX Runtime's WASM and smoke-model files are cached on first use"));
assert.ok(runtimeSource.includes("from 'onnxruntime-web/wasm'"), 'Browser bundle must import the WASM-only entry, not the JSEP-enabled default entry.');
assert.ok(runtimeSource.includes("mjs: new URL('./onnx/ort-wasm-simd-threaded.mjs', document.baseURI).href"));
assert.ok(runtimeSource.includes("wasm: new URL('./onnx/ort-wasm-simd-threaded.wasm', document.baseURI).href"));
assert.ok(!runtimeSource.includes('jsep.mjs') && !runtimeSource.includes('jsep.wasm'), 'WASM-only runtime must not request JSEP assets.');
assert.ok(runtimeSource.includes('ort.env.wasm.numThreads = 1'));
assert.ok(runtimeSource.includes("executionProviders: ['wasm']"));
assert.ok(runtimeSource.includes("new URL('./onnx/identity-smoke.onnx', document.baseURI).href"));
assert.ok(!runtimeSource.includes('http://') && !runtimeSource.includes('https://'),
  'The ONNX runtime must not reference a remote endpoint.');

(async () => {
  const ort = await import('onnxruntime-web/wasm');
  const distRoot = path.join(root, 'node_modules', 'onnxruntime-web', 'dist');
  ort.env.wasm.wasmPaths = {
    mjs: pathToFileURL(path.join(distRoot, 'ort-wasm-simd-threaded.mjs')).href,
    wasm: pathToFileURL(path.join(distRoot, 'ort-wasm-simd-threaded.wasm')).href
  };
  ort.env.wasm.numThreads = 1;

  const modelBytes = new Uint8Array(fs.readFileSync(path.join(assetRoot, 'identity-smoke.onnx')));
  const session = await ort.InferenceSession.create(modelBytes, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all'
  });
  try {
    const input = new ort.Tensor('float32', new Float32Array([7.25]), [1]);
    const output = await session.run({ x: input });
    assert.ok(output.y, 'The identity smoke model must return output tensor y.');
    assert.ok(Math.abs(Number(output.y.data[0]) - 7.25) < 0.0001,
      'WASM inference must preserve the synthetic input value.');
  } finally {
    await session.release();
  }

  console.log('PASS ONNX Runtime Web ' + ort.env.versions.web + ' WASM-only entry executes a real synthetic ONNX model.');
  console.log('PASS explicit local .mjs and .wasm overrides avoid JSEP/WebGPU helper imports.');
  console.log('PASS local WASM, loader, model and MIT license assets are bundled.');
  console.log('PASS Sally status UI and first-use offline PWA cache are wired locally.');
  console.log('PASS no remote model endpoint or Salary Pro user data is used by this smoke test.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
