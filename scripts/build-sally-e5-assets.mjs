import { createHash } from 'node:crypto';
import { createWriteStream, createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MODEL_ID = 'Xenova/multilingual-e5-small';
const REVISION = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
const BASE_URL = 'https://huggingface.co/' + MODEL_ID + '/resolve/' + REVISION + '/';
const MODEL_DIR = path.join(process.cwd(), 'www', 'models', 'Xenova', 'multilingual-e5-small');
const MANIFEST_PATH = path.join(MODEL_DIR, 'sally-e5-manifest.json');
const ASSETS = [
  { path: 'config.json', sha256: 'cb99455288675345e1a4f411438d5d0adbba5fbd3a67ea4fb03c015433b996c1' },
  { path: 'quant_config.json', sha256: '59d175f15264115f18c698d76e443b5d49fc6c8c599911c421405ef4f236e87d' },
  { path: 'sentencepiece.bpe.model', sha256: 'cfc8146abe2a0488e9e2a0c56de7952f7c11ab059eca145a0a727afce0db2865' },
  { path: 'special_tokens_map.json', sha256: 'd05497f1da52c5e09554c0cd874037a083e1dc1b9cfd48034d1c717f1afc07a7' },
  { path: 'tokenizer.json', sha256: '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39' },
  { path: 'tokenizer_config.json', sha256: 'a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b' },
  { path: 'onnx/model_quantized.onnx', sha256: 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193' }
];

async function sha256File(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

async function downloadAsset(asset) {
  const destination = path.join(MODEL_DIR, asset.path);
  const temporary = destination + '.part';
  await mkdir(path.dirname(destination), { recursive: true });
  try {
    const existing = await stat(destination);
    if (existing.isFile() && await sha256File(destination) === asset.sha256) {
      console.log('Verified existing asset:', asset.path, existing.size, 'bytes');
      return { path: asset.path, size: existing.size, sha256: asset.sha256 };
    }
  } catch (_) {}
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      await rm(temporary, { force: true });
      console.log('Downloading', asset.path, '(attempt', attempt + '/4)');
      const response = await fetch(BASE_URL + asset.path, { redirect: 'follow' });
      if (!response.ok || !response.body) throw new Error('HTTP ' + response.status + ' downloading ' + asset.path);
      const hash = createHash('sha256');
      let bytes = 0;
      const meter = new Transform({ transform(chunk, encoding, callback) {
        bytes += chunk.length;
        hash.update(chunk);
        callback(null, chunk);
      }});
      await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(temporary));
      const actualHash = hash.digest('hex');
      if (actualHash !== asset.sha256) throw new Error('SHA-256 mismatch for ' + asset.path + ': ' + actualHash);
      const headerSize = Number(response.headers.get('content-length'));
      if (Number.isFinite(headerSize) && headerSize > 0 && headerSize !== bytes) {
        throw new Error('Length mismatch for ' + asset.path + ': expected ' + headerSize + ', received ' + bytes);
      }
      await rename(temporary, destination);
      console.log('Verified', asset.path, bytes, 'bytes · SHA-256 OK');
      return { path: asset.path, size: bytes, sha256: actualHash };
    } catch (error) {
      lastError = error;
      await rm(temporary, { force: true });
      if (attempt < 4) await new Promise(resolve => setTimeout(resolve, attempt * 1500));
    }
  }
  throw new Error('Could not bundle ' + asset.path + ' after 4 attempts: ' + String(lastError?.message || lastError));
}

async function main() {
  await mkdir(MODEL_DIR, { recursive: true });
  const files = [];
  for (const asset of ASSETS) files.push(await downloadAsset(asset));
  const manifest = {
    schema: 'salary-pro-sally-e5-bundle/v1',
    modelId: MODEL_ID,
    revision: REVISION,
    dtype: 'q8',
    device: 'wasm',
    license: 'MIT',
    source: 'https://huggingface.co/' + MODEL_ID + '/tree/' + REVISION,
    files,
    totalBytes: files.reduce((sum, file) => sum + file.size, 0),
    generatedAt: new Date().toISOString()
  };
  await writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n');
  console.log('PASS pinned Sally E5 bundle:', files.length, 'files ·', (manifest.totalBytes / 1048576).toFixed(1), 'MiB');
}
main().catch(error => { console.error(error); process.exitCode = 1; });