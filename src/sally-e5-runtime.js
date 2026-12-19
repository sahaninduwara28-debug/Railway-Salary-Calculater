import { env, pipeline, ModelRegistry } from '@huggingface/transformers';
import { createResumableFetch } from './sally-e5-download.mjs';

(() => {
  'use strict';

  const MODEL_ID = 'Xenova/multilingual-e5-small';
  const MODEL_REVISION = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
  const MODEL_DTYPE = 'q8';
  const EMBEDDING_SIZE = 384;
  let extractorPromise = null;
  let extractorInstance = null;
  let activeProgressCallback = null;
  const expectedAssetSizes = new Map();

  // Use the WASM-only ONNX Runtime already loaded by Sally's verified runtime
  // bridge. No WebGPU/JSEP provider is enabled on this experimental path.
  const sharedOrt = globalThis[Symbol.for('onnxruntime')];
  if (!sharedOrt || !sharedOrt.InferenceSession || !sharedOrt.env?.wasm) {
    throw new Error('The shared local ONNX WASM runtime is not ready. Open the ONNX Runtime test once, then retry.');
  }

  env.allowRemoteModels = true; // Only the pinned public model files are fetched on explicit user action.
  env.allowLocalModels = true;
  env.useBrowserCache = true;
  env.useWasmCache = true;
  // Isolate this model's browser cache from earlier interrupted test downloads.
  // Invalidate any partial/corrupt model files cached by pre-fix Chromium downloads.
  env.cacheKey = 'salary-pro-sally-e5-cache-v2-range-no-store';

  function assetPathFromUrl(input) {
    try {
      const raw = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
      const segments = new URL(raw, document.baseURI).pathname.split('/').filter(Boolean);
      const resolveAt = segments.lastIndexOf('resolve');
      const encodedPath = resolveAt >= 0 ? segments.slice(resolveAt + 2) : segments.slice(-1);
      return encodedPath.map(part => decodeURIComponent(part)).join('/');
    } catch (_) {
      return '';
    }
  }

  env.fetch = createResumableFetch({
    getExpectedSize(input) {
      return expectedAssetSizes.get(assetPathFromUrl(input)) ?? null;
    },
    onEvent(event) {
      if (typeof activeProgressCallback === 'function') {
        try { activeProgressCallback(event); } catch (_) { /* Diagnostics must not interrupt downloads. */ }
      }
    }
  });
  env.backends.onnx.wasm.wasmPaths = {
    mjs: new URL('./onnx/ort-wasm-simd-threaded.mjs', document.baseURI).href,
    wasm: new URL('./onnx/ort-wasm-simd-threaded.wasm', document.baseURI).href
  };
  env.backends.onnx.wasm.numThreads = 1;

  async function inspectModelAssets(onProgress) {
    const options = { revision: MODEL_REVISION, dtype: MODEL_DTYPE, device: 'wasm' };
    const files = await ModelRegistry.get_pipeline_files('feature-extraction', MODEL_ID, options);
    const metadata = await Promise.all(files.map(async file => {
      try {
        const item = await ModelRegistry.get_file_metadata(MODEL_ID, file, options);
        return {
          file,
          exists: item.exists === true,
          size: Number(item.size) || 0,
          fromCache: item.fromCache === true
        };
      } catch (error) {
        return { file, exists: false, size: 0, fromCache: false, metadataError: String(error?.message || error) };
      }
    }));
    expectedAssetSizes.clear();
    for (const item of metadata) {
      if (item.size > 0) expectedAssetSizes.set(item.file, item.size);
    }
    const totalBytes = metadata.reduce((sum, item) => sum + item.size, 0);
    const manifest = {
      files: metadata,
      totalBytes,
      modelBytes: metadata.filter(item => /onnx\/.*\.onnx$/i.test(item.file)).reduce((sum, item) => sum + item.size, 0),
      cachedFiles: metadata.filter(item => item.fromCache).length
    };
    if (typeof onProgress === 'function') {
      try { onProgress({ status: 'manifest', ...manifest }); } catch (_) { /* UI callbacks must not interrupt model loading */ }
    }
    return manifest;
  }

  function ensureModel(onProgress) {
    if (extractorInstance) return Promise.resolve(extractorInstance);
    if (extractorPromise) return extractorPromise;

    extractorPromise = (async () => {
      activeProgressCallback = typeof onProgress === 'function' ? onProgress : null;
      try {
        let manifest = null;
        try {
          manifest = await inspectModelAssets(onProgress);
        } catch (error) {
          if (typeof onProgress === 'function') {
            try {
              onProgress({
                status: 'preflight_warning',
                message: String(error?.message || error).slice(0, 220)
              });
            } catch (_) { /* UI callbacks must not interrupt model loading. */ }
          }
        }

        const extractor = await pipeline('feature-extraction', MODEL_ID, {
          revision: MODEL_REVISION,
          device: 'wasm',
          dtype: MODEL_DTYPE,
          progress_callback: detail => {
            if (typeof onProgress === 'function') {
              try { onProgress(detail || {}); } catch (_) { /* UI callbacks must not interrupt model loading. */ }
            }
          }
        });
        if (!extractor || typeof extractor !== 'function') {
          throw new Error('Transformers.js did not return a feature-extraction pipeline.');
        }

        // Loading the model once is not enough: verify every required asset
        // is present in the persistent Cache API before enabling offline search.
        if (env.useBrowserCache) {
          const cacheState = await ModelRegistry.is_pipeline_cached_files(
            'feature-extraction',
            MODEL_ID,
            { revision: MODEL_REVISION, dtype: MODEL_DTYPE, device: 'wasm' }
          );
          if (!cacheState?.allCached) {
            const missing = (cacheState?.files || [])
              .filter(item => !item.cached)
              .map(item => item.file || item.name || 'unknown asset');
            throw new Error(
              'The E5 model loaded but its full offline cache could not be verified. ' +
              'Missing cached assets: ' + (missing.join(', ') || 'one or more model files') +
              '. Check free storage and retry.'
            );
          }
          if (typeof onProgress === 'function') {
            try {
              onProgress({
                status: 'cache_verified',
                fileCount: (cacheState.files || []).length,
                totalBytes: manifest?.totalBytes || 0
              });
            } catch (_) { /* Diagnostics must not interrupt model loading. */ }
          }
        }

        extractorInstance = extractor;
        return extractorInstance;
      } finally {
        activeProgressCallback = null;
      }
    })().catch(error => {
      extractorPromise = null;
      throw error;
    });

    return extractorPromise;
  }
  function vectorFromTensor(tensor, row, expectedRows) {
    if (!tensor || !Array.isArray(tensor.dims) || tensor.dims.length !== 2) {
      throw new Error('The E5 model returned an unexpected embedding tensor.');
    }
    if (tensor.dims[0] !== expectedRows || tensor.dims[1] !== EMBEDDING_SIZE) {
      throw new Error('Expected ' + expectedRows + ' × ' + EMBEDDING_SIZE +
        ' embeddings; received ' + tensor.dims.join(' × ') + '.');
    }
    const start = row * EMBEDDING_SIZE;
    const vector = Array.from(tensor.data.slice(start, start + EMBEDDING_SIZE), Number);
    if (vector.length !== EMBEDDING_SIZE || vector.some(value => !Number.isFinite(value))) {
      throw new Error('The E5 model returned an invalid embedding.');
    }
    return vector;
  }

  async function search(query, documents, onProgress) {
    const cleanQuery = String(query || '').trim();
    if (!cleanQuery) throw new Error('Enter a Sinhala or English search query.');
    if (!Array.isArray(documents) || documents.length < 2 || documents.length > 32) {
      throw new Error('The local demo needs between 2 and 32 passages.');
    }
    const extractor = await ensureModel(onProgress);

    // E5 uses explicit query:/passage: prefixes, including for non-English text.
    const inputs = [
      'query: ' + cleanQuery,
      ...documents.map(item => 'passage: ' + String(item.text || '').trim())
    ];
    const embeddings = await extractor(inputs, { pooling: 'mean', normalize: true });
    const queryVector = vectorFromTensor(embeddings, 0, inputs.length);

    const results = documents.map((document, index) => {
      const passageVector = vectorFromTensor(embeddings, index + 1, inputs.length);
      let similarity = 0;
      for (let i = 0; i < EMBEDDING_SIZE; i++) {
        similarity += queryVector[i] * passageVector[i];
      }
      return {
        id: String(document.id || index),
        title: String(document.title || 'Local passage'),
        text: String(document.text || ''),
        language: String(document.language || 'unknown'),
        similarity
      };
    }).sort((a, b) => b.similarity - a.similarity);

    return {
      model: MODEL_ID,
      revision: MODEL_REVISION,
      dimension: EMBEDDING_SIZE,
      provider: 'wasm',
      resultCount: results.length,
      results
    };
  }

  window.SalaryProE5Model = Object.freeze({
    modelId: MODEL_ID,
    revision: MODEL_REVISION,
    dtype: MODEL_DTYPE,
    embeddingSize: EMBEDDING_SIZE,
    async prepare(onProgress) {
      const extractor = await ensureModel(onProgress);
      return {
        ready: true,
        model: MODEL_ID,
        revision: MODEL_REVISION,
        dtype: MODEL_DTYPE,
        embeddingSize: EMBEDDING_SIZE,
        device: 'wasm',
        provider: 'wasm',
        cache: env.useBrowserCache ? 'browser-cache-enabled' : 'browser-cache-disabled'
      };
    },
    async search(query, documents) {
      return search(query, documents);
    }
  });
})();
