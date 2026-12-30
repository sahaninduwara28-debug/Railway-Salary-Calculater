import * as ort from 'onnxruntime-web/wasm';

(() => {
  'use strict';

  const VERSION = '1.31.1';
  let activeSmokeTest = null;

  // The app ships both runtime loader and WASM binary locally. Use CPU/WASM
  // with one thread so it does not require cross-origin isolation or WebGPU.
  ort.env.wasm.wasmPaths = {
    mjs: new URL('./onnx/ort-wasm-simd-threaded.mjs', document.baseURI).href,
    wasm: new URL('./onnx/ort-wasm-simd-threaded.wasm', document.baseURI).href
  };
  ort.env.wasm.numThreads = 1;

  // Do not register this instance on globalThis[Symbol.for('onnxruntime')]:
  // Transformers.js 4.3.2 skips populating supportedDevices/defaultDevices when
  // that symbol is pre-set, causing device='wasm' to throw "Unsupported device".
  // The E5 bundle instead aliases onnxruntime-web/webgpu to onnxruntime-web/wasm.

  async function runSmokeTest() {
    let session = null;
    const startedAt = performance.now();
    try {
      const modelUrl = new URL('./onnx/identity-smoke.onnx', document.baseURI).href;
      const response = await fetch(modelUrl, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error('Local ONNX smoke model returned HTTP ' + response.status + '.');
      }
      const modelBytes = new Uint8Array(await response.arrayBuffer());
      session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all'
      });
      const input = new ort.Tensor('float32', new Float32Array([7.25]), [1]);
      const results = await session.run({ x: input });
      const output = Number(results.y?.data?.[0]);
      if (!Number.isFinite(output) || Math.abs(output - 7.25) > 0.0001) {
        throw new Error('ONNX smoke output mismatch: expected 7.25, received ' + output + '.');
      }
      return {
        ok: true,
        version: VERSION,
        provider: 'wasm',
        output,
        elapsedMs: Math.max(0, performance.now() - startedAt)
      };
    } finally {
      if (session) {
        try { await session.release(); } catch (_) { /* cleanup must not hide test result */ }
      }
    }
  }

  window.SalaryProOnnxRuntime = Object.freeze({
    version: VERSION,
    provider: 'wasm',
    async smokeTest() {
      if (activeSmokeTest) return activeSmokeTest;
      activeSmokeTest = runSmokeTest();
      try {
        return await activeSmokeTest;
      } finally {
        activeSmokeTest = null;
      }
    }
  });
})();