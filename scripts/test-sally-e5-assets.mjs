import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const modelDir = path.join(process.cwd(), 'www', 'models', 'Xenova', 'multilingual-e5-small');
const manifest = JSON.parse(await readFile(path.join(modelDir, 'sally-e5-manifest.json'), 'utf8'));
assert.equal(manifest.schema, 'salary-pro-sally-e5-bundle/v1');
assert.equal(manifest.modelId, 'Xenova/multilingual-e5-small');
assert.equal(manifest.revision, '761b726dd34fb83930e26aab4e9ac3899aa1fa78');
assert.equal(manifest.dtype, 'q8');
assert.ok(Array.isArray(manifest.files) && manifest.files.length >= 7);
for (const item of manifest.files) {
  const filePath = path.join(modelDir, item.path);
  const fileStat = await stat(filePath);
  assert.ok(fileStat.isFile() && fileStat.size === item.size && item.size > 0, 'Missing or truncated asset: ' + item.path);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  assert.equal(hash.digest('hex'), item.sha256, 'SHA-256 mismatch: ' + item.path);
}
assert.ok(manifest.files.some(file => file.path === 'onnx/model_quantized.onnx' && file.size >= 100 * 1024 * 1024));
assert.equal(manifest.totalBytes, manifest.files.reduce((sum, file) => sum + file.size, 0));
console.log('PASS pinned E5 bundle integrity:', manifest.files.length, 'files ·', (manifest.totalBytes / 1048576).toFixed(1), 'MiB');