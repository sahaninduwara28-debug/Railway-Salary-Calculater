import { env, pipeline, ModelRegistry } from '@huggingface/transformers';
import { createResumableFetch } from './sally-e5-download.mjs';

(() => {
  'use strict';

  const MODEL_ID = 'Xenova/multilingual-e5-small';
  const MODEL_REVISION = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
  const MODEL_DTYPE = 'q8';
  const EMBEDDING_SIZE = 384;
  const MAX_SEARCH_DOCUMENTS = 8;
  const REQUIRED_PIPELINE_FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'];
  const documentEmbeddingCache = new Map();
  const MAX_DOCUMENT_EMBEDDING_CACHE_ENTRIES = 3;
  let extractorPromise = null;
  let extractorInstance = null;
  let activeProgressCallback = null;
  let modelWarmupDurationMs = 0;
  const expectedAssetSizes = new Map();
  const MODEL_ASSET_BASE = '/models/Xenova/multilingual-e5-small/';
  const MODEL_MANIFEST_URL = MODEL_ASSET_BASE + 'sally-e5-manifest.json';
  let bundledManifestPromise = null;
  let bundledManifest = null;

  // Transformers.js is bundled with esbuild aliasing onnxruntime-web/webgpu to
  // onnxruntime-web/wasm so no WebGPU/JSEP loader is included and
  // supportedDevices/defaultDevices include 'wasm'.
  env.allowRemoteModels = true; // Only the pinned public model files are fetched on explicit user action.
  env.allowLocalModels = true;
  env.localModelPath = '/models/';
  env.useBrowserCache = true;
  env.useWasmCache = true;
  // Isolate this model's browser cache from earlier interrupted test downloads.
  // Invalidate any partial/corrupt model files cached by pre-fix Chromium downloads.
  env.cacheKey = 'salary-pro-sally-e5-cache-v3-bundled-assets';

  function safeBaseUrl() {
    if (typeof document !== 'undefined' && document.baseURI) return document.baseURI;
    if (typeof globalThis.location !== 'undefined' && globalThis.location.href) return globalThis.location.href;
    return 'https://localhost/';
  }

  function assetPathFromUrl(input) {
    try {
      const raw = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
      const segments = new URL(raw, safeBaseUrl()).pathname.split('/').filter(Boolean);
      const resolveAt = segments.lastIndexOf('resolve');
      const modelAt = segments.findIndex((part, index) => part === 'Xenova' && segments[index + 1] === 'multilingual-e5-small');
      const encodedPath = resolveAt >= 0
        ? segments.slice(resolveAt + 2)
        : modelAt >= 0
          ? segments.slice(modelAt + 2)
          : segments.slice(-1);
      return encodedPath.map(part => decodeURIComponent(part)).join('/');
    } catch (_) {
      return '';
    }
  }

  function isSameOriginBundledAsset(input) {
    try {
      const base = safeBaseUrl();
      const raw = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
      const target = new URL(raw, base);
      return target.origin === new URL(base).origin && target.pathname.startsWith(MODEL_ASSET_BASE);
    } catch (_) {
      return false;
    }
  }

  function emitDiagnostic(event) {
    if (typeof activeProgressCallback === 'function') {
      try { activeProgressCallback(event); } catch (_) { /* Diagnostics must not interrupt downloads. */ }
    }
  }

  function populateExpectedAssetSizes(files) {
    expectedAssetSizes.clear();
    for (const item of files) {
      const key = item.file || item.path;
      const size = Number(item.size) || 0;
      if (key && size > 0) expectedAssetSizes.set(key, size);
    }
  }

  const resumableFetch = createResumableFetch({
    getExpectedSize(input) {
      return expectedAssetSizes.get(assetPathFromUrl(input)) ?? null;
    },
    onEvent: emitDiagnostic
  });

  async function fetchBundledAsset(input, init = {}) {
    const method = String(init.method || (
      typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET'
    )).toUpperCase();
    const assetPath = assetPathFromUrl(input);
    const fileLabel = assetPath.split('/').pop() || 'model asset';
    const expectedBytes = expectedAssetSizes.get(assetPath) ?? null;

    emitDiagnostic({
      status: 'network_request',
      file: fileLabel,
      attempt: 1,
      maxAttempts: 1,
      phase: 'bundled',
      rangeStart: null,
      expectedBytes
    });

    const response = await globalThis.fetch(input, {
      ...init,
      method,
      cache: 'no-store'
    });

    emitDiagnostic({
      status: 'network_response',
      file: fileLabel,
      attempt: 1,
      httpStatus: response.status,
      contentLength: response.headers.get('content-length') || (expectedBytes ? String(expectedBytes) : null),
      contentEncoding: response.headers.get('content-encoding') || 'identity',
      acceptRanges: response.headers.get('accept-ranges') || 'local-asset',
      contentRange: response.headers.get('content-range'),
      redirected: response.redirected === true,
      finalHost: (() => { try { return new URL(response.url, safeBaseUrl()).host; } catch (_) { return 'localhost'; } })()
    });

    // Capacitor WebViewLocalServer omits Content-Length on regular local asset
    // responses. Supplying the verified manifest size avoids repeated buffer
    // reallocations without wrapping the body in an eager ReadableStream reader.
    if (method === 'GET' && response.status === 200 && expectedBytes && !response.headers.get('content-length')) {
      const headers = new Headers(response.headers);
      headers.set('content-length', String(expectedBytes));
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers
      });
    }
    return response;
  }

  env.fetch = function sallyE5Fetch(input, init = {}) {
    const method = String(init.method || (
      typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET'
    )).toUpperCase();
    if (bundledManifest && method === 'GET' && isSameOriginBundledAsset(input)) {
      return fetchBundledAsset(input, init);
    }
    return resumableFetch(input, init);
  };
  env.backends.onnx.wasm.wasmPaths = {
    mjs: new URL('./onnx/ort-wasm-simd-threaded.mjs', safeBaseUrl()).href,
    wasm: new URL('./onnx/ort-wasm-simd-threaded.wasm', safeBaseUrl()).href
  };
  env.backends.onnx.wasm.numThreads = 1;

  function isNativeAndroidApp() {
    if (globalThis.__SALARY_PRO_NATIVE_ANDROID__ === true) return true;
    const capacitor = globalThis.Capacitor || globalThis.window?.Capacitor;
    try {
      return capacitor?.isNativePlatform?.() === true && capacitor?.getPlatform?.() === 'android';
    } catch (_) {
      return false;
    }
  }

  async function configureModelSource(onProgress) {
    if (!bundledManifestPromise) {
      bundledManifestPromise = (async () => {
        let response = null;
        try {
          response = await globalThis.fetch(MODEL_MANIFEST_URL, { cache: 'no-store' });
        } catch (_) {}
        if (!response?.ok) {
          if (isNativeAndroidApp()) {
            throw new Error('This Android APK does not contain the pinned Sally E5 model bundle. Install the bundled-model APK build; do not retry the 140 MB network download.');
          }
          return null;
        }
        const manifest = await response.json();
        if (manifest?.schema !== 'salary-pro-sally-e5-bundle/v1' ||
            manifest?.modelId !== MODEL_ID ||
            manifest?.revision !== MODEL_REVISION ||
            manifest?.dtype !== MODEL_DTYPE ||
            !Array.isArray(manifest.files)) {
          throw new Error('The bundled Sally E5 asset manifest is invalid or belongs to another model revision.');
        }
        const assets = new Map(manifest.files.map(item => [item.path, item]));
        const missing = REQUIRED_PIPELINE_FILES.filter(file => !assets.has(file) || !(Number(assets.get(file).size) > 0));
        if (missing.length) throw new Error('The Sally E5 APK bundle is incomplete. Missing: ' + missing.join(', '));
        env.localModelPath = '/models/';
        env.allowLocalModels = true;
        env.allowRemoteModels = false;
        env.useBrowserCache = false;
        // Bundled WASM assets are already served from the APK; skip Cache API
        // lookups and blob-factory rewriting on Android WebView.
        env.useWasmCache = false;
        populateExpectedAssetSizes(manifest.files);
        bundledManifest = manifest;
        return manifest;
      })().catch(error => {
        bundledManifestPromise = null;
        throw error;
      });
    }
    const manifest = await bundledManifestPromise;
    if (manifest && typeof onProgress === 'function') {
      try {
        onProgress({
          status: 'asset_bundle',
          fileCount: manifest.files.length,
          totalBytes: manifest.totalBytes || 0,
          model: MODEL_ID,
          revision: MODEL_REVISION
        });
      } catch (_) {}
    }
    return manifest;
  }

  async function inspectModelAssets(onProgress, localBundle = null) {
    const options = { revision: MODEL_REVISION, dtype: MODEL_DTYPE, device: 'wasm' };
    let metadata;
    if (localBundle) {
      // Read directly from the verified APK bundle manifest instead of calling
      // ModelRegistry.get_pipeline_files(), which opens full local GET streams
      // in Transformers.js 4.3.2 without cancelling their response bodies.
      const bundledFiles = new Map(localBundle.files.map(item => [item.path, item]));
      const missing = REQUIRED_PIPELINE_FILES.filter(file => !bundledFiles.has(file));
      if (missing.length) throw new Error('The bundled E5 APK is missing required pipeline files: ' + missing.join(', '));
      metadata = REQUIRED_PIPELINE_FILES.map(file => ({
        file,
        exists: true,
        size: Number(bundledFiles.get(file).size) || 0,
        fromCache: false,
        bundled: true
      }));
    } else {
      const files = await ModelRegistry.get_pipeline_files('feature-extraction', MODEL_ID, options);
      metadata = await Promise.all(files.map(async file => {
        try {
          const item = await ModelRegistry.get_file_metadata(MODEL_ID, file, options);
          return { file, exists: item.exists === true, size: Number(item.size) || 0, fromCache: item.fromCache === true };
        } catch (error) {
          return { file, exists: false, size: 0, fromCache: false, metadataError: String(error?.message || error) };
        }
      }));
      populateExpectedAssetSizes(metadata);
    }
    const totalBytes = metadata.reduce((sum, item) => sum + item.size, 0);
    const manifest = {
      files: metadata,
      totalBytes,
      modelBytes: metadata.filter(item => /onnx\/.*\.onnx$/i.test(item.file)).reduce((sum, item) => sum + item.size, 0),
      cachedFiles: metadata.filter(item => item.fromCache).length,
      bundled: !!localBundle
    };
    if (typeof onProgress === 'function') {
      try { onProgress({ status: 'manifest', ...manifest }); } catch (_) {}
    }
    return manifest;
  }

  function ensureModel(onProgress) {
    if (extractorInstance) return Promise.resolve(extractorInstance);
    if (extractorPromise) return extractorPromise;

    extractorPromise = (async () => {
      let settled = false;
      activeProgressCallback = typeof onProgress === 'function' ? onProgress : null;
      try {
        const localBundle = await configureModelSource(onProgress);
        let manifest = null;
        try {
          manifest = await inspectModelAssets(onProgress, localBundle);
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
            if (!settled && typeof onProgress === 'function') {
              try { onProgress(detail || {}); } catch (_) { /* UI callbacks must not interrupt model loading. */ }
            }
          }
        });
        if (!extractor || typeof extractor !== 'function') {
          throw new Error('Transformers.js did not return a feature-extraction pipeline.');
        }

        // Bundled Android assets are read directly from the APK; do not duplicate 140 MB in Cache API.
        // Web/PWA first-use downloads still require complete persistent-cache verification.
        if (localBundle) {
          const bundleFiles = new Set(localBundle.files.map(item => item.path));
          const missing = REQUIRED_PIPELINE_FILES.filter(file => !bundleFiles.has(file));
          if (missing.length) throw new Error('The packaged E5 model is incomplete: ' + missing.join(', '));
          if (typeof onProgress === 'function') {
            try {
              onProgress({
                status: 'asset_bundle_verified',
                fileCount: localBundle.files.length,
                totalBytes: localBundle.totalBytes || manifest?.totalBytes || 0
              });
            } catch (_) {}
          }
        } else if (env.useBrowserCache) {
          const cacheState = await ModelRegistry.is_pipeline_cached_files(
            'feature-extraction',
            MODEL_ID,
            { revision: MODEL_REVISION, dtype: MODEL_DTYPE, device: 'wasm' }
          );
          if (!cacheState?.allCached) {
            const missing = (cacheState?.files || []).filter(item => !item.cached).map(item => item.file || item.name || 'unknown asset');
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
            } catch (_) {}
          }
        }

        const warmupStartedAt = Date.now();
        if (typeof onProgress === 'function') {
          try { onProgress({ status: 'warmup_started', provider: 'wasm' }); } catch (_) {}
        }
        const warmupOutput = await extractor(
          ['query: Salary Pro offline engine readiness check'],
          { pooling: 'mean', normalize: true }
        );
        vectorFromTensor(warmupOutput, 0, 1);
        modelWarmupDurationMs = Math.max(0, Date.now() - warmupStartedAt);
        if (typeof onProgress === 'function') {
          try { onProgress({ status: 'warmup_completed', durationMs: modelWarmupDurationMs, provider: 'wasm' }); } catch (_) {}
        }
        extractorInstance = extractor;
        return extractorInstance;
      } finally {
        settled = true;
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

  function documentEmbeddingKey(documents) {
    return documents.map(item => [
      String(item.id || ''),
      String(item.title || ''),
      String(item.language || ''),
      String(item.text || '')
    ].join('\u0000')).join('\u0001');
  }

  async function search(query, documents, onProgress) {
    const cleanQuery = String(query || '').trim();
    if (!cleanQuery) throw new Error('Enter a Sinhala or English search query.');
    if (!Array.isArray(documents) || documents.length < 2 || documents.length > MAX_SEARCH_DOCUMENTS) {
      throw new Error('Offline semantic search accepts between 2 and ' + MAX_SEARCH_DOCUMENTS + ' saved passages.');
    }
    const extractor = await ensureModel(onProgress);
    const cacheKey = documentEmbeddingKey(documents);
    let documentVectors = documentEmbeddingCache.get(cacheKey);
    const reusedDocumentEmbeddings = !!documentVectors;
    let queryVector;

    if (documentVectors) {
      // Reuse saved-source embeddings. Repeat searches embed only the new query.
      const queryOutput = await extractor(['query: ' + cleanQuery], { pooling: 'mean', normalize: true });
      queryVector = vectorFromTensor(queryOutput, 0, 1);
    } else {
      const inputs = [
        'query: ' + cleanQuery,
        ...documents.map(item => 'passage: ' + String(item.text || '').trim())
      ];
      const embeddings = await extractor(inputs, { pooling: 'mean', normalize: true });
      queryVector = vectorFromTensor(embeddings, 0, inputs.length);
      documentVectors = documents.map((_, index) => vectorFromTensor(embeddings, index + 1, inputs.length));
      documentEmbeddingCache.set(cacheKey, documentVectors);
      while (documentEmbeddingCache.size > MAX_DOCUMENT_EMBEDDING_CACHE_ENTRIES) {
        documentEmbeddingCache.delete(documentEmbeddingCache.keys().next().value);
      }
    }

    const results = documents.map((document, index) => {
      const passageVector = documentVectors[index];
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
      reusedDocumentEmbeddings,
      resultCount: results.length,
      results
    };
  }

  globalThis.SalaryProE5Model = Object.freeze({
    modelId: MODEL_ID,
    revision: MODEL_REVISION,
    dtype: MODEL_DTYPE,
    embeddingSize: EMBEDDING_SIZE,
    isReady() {
      return !!extractorInstance;
    },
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
        warmupMs: modelWarmupDurationMs,
        cache: bundledManifest ? 'bundled-apk-assets' : env.useBrowserCache ? 'browser-cache-enabled' : 'browser-cache-disabled'
      };
    },
    async search(query, documents) {
      return search(query, documents);
    }
  });
})();