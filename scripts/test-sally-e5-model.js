'use strict';

const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');

const MODEL_ID = 'Xenova/multilingual-e5-small';
const MODEL_REVISION = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
const DIMENSION = 384;

function cosine(a, b) {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

(async () => {
  const { env, pipeline, ModelRegistry } = await import('@huggingface/transformers');
  env.allowRemoteModels = true;
  env.allowLocalModels = true;
  env.useFSCache = true;
  env.useBrowserCache = false;
  env.cacheDir = path.join(os.tmpdir(), 'salary-pro-e5-model-cache');

  const modelFiles = await ModelRegistry.get_pipeline_files('feature-extraction', MODEL_ID, {
    revision: MODEL_REVISION,
    dtype: 'q8',
    device: 'cpu'
  });
  assert.ok(modelFiles.some(file => /\.onnx$/i.test(file)), 'Model manifest must include an ONNX file.');
  const fileMetadata = await Promise.all(modelFiles.map(async file => ({
    file,
    metadata: await ModelRegistry.get_file_metadata(MODEL_ID, file, { revision: MODEL_REVISION })
  })));
  const modelWeights = fileMetadata.filter(item => /\.onnx$/i.test(item.file));
  const modelWeightBytes = modelWeights.reduce((sum, item) => sum + (Number(item.metadata?.size) || 0), 0);
  assert.ok(modelWeightBytes >= 100 * 1024 * 1024,
    'Pinned q8 model manifest must include the expected large ONNX weights; received ' + modelWeightBytes + ' bytes.');
  console.log('Pinned model files:', modelFiles.join(', '));
  console.log('Expected ONNX weight download:', (modelWeightBytes / 1048576).toFixed(1), 'MiB');

  const progressFiles = new Set();
  const extractor = await pipeline('feature-extraction', MODEL_ID, {
    revision: MODEL_REVISION,
    device: 'cpu',
    dtype: 'q8',
    progress_callback: info => {
      if (info?.file) progressFiles.add(info.file);
      if (info?.status === 'progress' && Number.isFinite(info.progress)) {
        const pct = Math.round(info.progress);
        if (pct === 100) console.log('Downloaded model resource:', info.file || 'resource');
      }
    }
  });

  const cacheStatus = await ModelRegistry.is_pipeline_cached_files('feature-extraction', MODEL_ID, {
    revision: MODEL_REVISION,
    dtype: 'q8',
    device: 'cpu'
  });
  assert.equal(cacheStatus.allCached, true,
    'Every E5 model, tokenizer and config file must be present in persistent cache after model load. Missing: ' +
    cacheStatus.files.filter(item => !item.cached).map(item => item.file).join(', '));
  console.log('PASS all E5 pipeline assets are present in the persistent test cache.');

  const englishQuery = 'query: How do I apply for annual leave?';
  const sinhalaQuery = 'query: වාර්ෂික නිවාඩු ලබා ගැනීමට අයදුම් කරන්නේ කෙසේද?';
  const passages = [
    'passage: An employee may request annual leave by submitting the approved leave application form.',
    'passage: Overtime claims should record approved duty hours and the applicable overtime category.',
    'passage: Monthly salary is calculated using the approved salary scale and payable allowances.',
    'passage: සේවකයෙකුට වාර්ෂික නිවාඩු ලබා ගැනීමට අනුමත නිවාඩු අයදුම්පත ඉදිරිපත් කළ හැකිය.',
    'passage: අතිකාල දීමනාව සඳහා අනුමත රාජකාරි පැය සහ අදාළ අතිකාල වර්ගය සටහන් කළ යුතුය.',
    'passage: මාසික වැටුප අනුමත වැටුප් පරිමාණය සහ ගෙවිය යුතු දීමනා අනුව ගණනය කරයි.'
  ];

  const output = await extractor([englishQuery, sinhalaQuery, ...passages], {
    pooling: 'mean',
    normalize: true
  });

  assert.deepEqual(output.dims, [8, DIMENSION]);
  const vectors = [];
  for (let row = 0; row < output.dims[0]; row++) {
    const vector = Array.from(output.data.slice(row * DIMENSION, (row + 1) * DIMENSION), Number);
    assert.equal(vector.length, DIMENSION);
    assert.ok(vector.every(Number.isFinite), 'Every embedding value must be finite.');
    const norm = Math.hypot(...vector);
    assert.ok(norm > 0.98 && norm < 1.02, 'Mean-pooled embeddings must be L2 normalized; got ' + norm);
    vectors.push(vector);
  }

  const englishScores = passages.map((_, index) => ({
    index,
    score: cosine(vectors[0], vectors[index + 2])
  })).sort((a, b) => b.score - a.score);
  const sinhalaScores = passages.map((_, index) => ({
    index,
    score: cosine(vectors[1], vectors[index + 2])
  })).sort((a, b) => b.score - a.score);

  assert.ok(englishScores[0].index === 0 || englishScores[0].index === 3,
    'English annual-leave query should retrieve an annual-leave passage first.');
  assert.ok(sinhalaScores[0].index === 3 || sinhalaScores[0].index === 0,
    'Sinhala annual-leave query should retrieve an annual-leave passage first.');

  console.log('PASS ' + MODEL_ID + ' @ ' + MODEL_REVISION);
  console.log('PASS actual ONNX q8 model inference on English and Sinhala text.');
  console.log('PASS 384-dimensional mean-pooled, normalized embeddings.');
  console.log('English annual-leave top match:', englishScores[0].index, englishScores[0].score.toFixed(4));
  console.log('Sinhala annual-leave top match:', sinhalaScores[0].index, sinhalaScores[0].score.toFixed(4));
  console.log('PASS same-language semantic retrieval on the built-in synthetic corpus.');
  console.log('Downloaded model resources:', progressFiles.size);
  if (typeof extractor.dispose === 'function') await extractor.dispose();
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
