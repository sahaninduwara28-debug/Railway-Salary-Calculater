import assert from 'node:assert/strict';
import { createResumableFetch } from '../src/sally-e5-download.mjs';

const payload = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
const asArray = async response => new Uint8Array(await response.arrayBuffer());
const makeResumeResponse = (start, total = payload.length, rangeStart = start) => {
  const body = payload.slice(start, total);
  return new Response(body, {
    status: 206,
    headers: {
      'content-length': String(body.length),
      'content-range': 'bytes ' + rangeStart + '-' + (total - 1) + '/' + total,
      etag: '"model-v1"'
    }
  });
};

async function testTransientHttpRetry() {
  let calls = 0;
  const cacheModes = [];
  const events = [];
  const fetch = createResumableFetch({
    fetchImpl: async (_url, init) => {
      calls++;
      cacheModes.push(init.cache);
      if (calls === 1) return new Response('temporary unavailable', { status: 503 });
      return new Response(payload, { headers: { 'content-length': String(payload.length) } });
    },
    onEvent: e => events.push(e),
    maxRetries: 2,
    requestTimeoutMs: 1000,
    idleTimeoutMs: 1000,
    baseDelayMs: 1,
    maxDelayMs: 2
  });

  const response = await fetch('https://huggingface.co/example/model.bin');
  assert.deepEqual(await asArray(response), payload);
  assert.equal(calls, 2);
  assert.deepEqual(cacheModes, ['no-store', 'no-store'],
    'Full model GET retries must bypass the Chromium HTTP cache.');
  assert.ok(events.some(e => e.status === 'network_retry' && e.httpStatus === 503));
  assert.ok(events.some(e => e.status === 'network_request'));
  assert.ok(events.some(e => e.status === 'network_response' && e.httpStatus === 200));
  assert.ok(events.some(e => e.status === 'network_chunk' && e.loaded === payload.length));
  assert.ok(events.some(e => e.status === 'network_stream_complete' && e.loaded === payload.length));
  console.log('PASS transient HTTP 503 retries before model download.');
}

async function testInterruptedStreamResumesAtExactByte() {
  let calls = 0;
  const ranges = [];
  const cacheModes = [];
  const events = [];
  const fetch = createResumableFetch({
    fetchImpl: async (_url, init) => {
      calls++;
      cacheModes.push(init.cache);
      const range = new Headers(init.headers).get('range');
      if (range) {
        ranges.push(range);
        assert.equal(range, 'bytes=5-');
        return makeResumeResponse(5);
      }
      let sent = false;
      return new Response(new ReadableStream({
        pull(controller) {
          if (!sent) {
            sent = true;
            controller.enqueue(payload.slice(0, 5));
          } else {
            controller.error(new TypeError('simulated connection reset'));
          }
        }
      }), {
        headers: {
          'content-length': String(payload.length),
          'accept-ranges': 'bytes',
          etag: '"model-v1"'
        }
      });
    },
    onEvent: e => events.push(e),
    maxRetries: 2,
    requestTimeoutMs: 1000,
    idleTimeoutMs: 1000,
    baseDelayMs: 1,
    maxDelayMs: 2
  });

  const response = await fetch('https://huggingface.co/example/model.bin');
  assert.deepEqual(await asArray(response), payload);
  assert.equal(calls, 2);
  assert.deepEqual(ranges, ['bytes=5-']);
  assert.deepEqual(cacheModes, ['no-store', 'no-store'],
    'Initial and resumed model GETs must both bypass the Chromium HTTP cache.');
  assert.ok(events.some(e => e.status === 'network_resume' && e.loaded === 5));
  assert.ok(events.some(e => e.status === 'network_resumed' && e.loaded === 5));
  console.log('PASS interrupted model stream resumes at the exact received byte without duplication.');
}

async function testIdleStreamResumes() {
  let calls = 0;
  const events = [];
  const fetch = createResumableFetch({
    fetchImpl: async (_url, init) => {
      calls++;
      const range = new Headers(init.headers).get('range');
      if (range) throw new Error('A zero-byte stall must restart from the beginning, not send Range.');
      if (calls > 1) return new Response(payload.slice(0, 8), {
        headers: { 'content-length': '8', etag: '"model-v1"' }
      });
      return new Response(new ReadableStream({
        start(controller) {
          init.signal.addEventListener('abort', () => {
            try { controller.error(new Error('request aborted after idle timeout')); } catch (_) {}
          }, { once: true });
        }
      }), {
        headers: { 'content-length': '8', etag: '"model-v1"' }
      });
    },
    onEvent: e => events.push(e),
    maxRetries: 2,
    requestTimeoutMs: 500,
    idleTimeoutMs: 20,
    baseDelayMs: 1,
    maxDelayMs: 2
  });

  const response = await fetch('https://huggingface.co/example/idle-model.bin');
  assert.deepEqual(await asArray(response), payload.slice(0, 8));
  assert.equal(calls, 2);
  assert.ok(events.some(e => e.status === 'network_resume'));
  console.log('PASS stalled model stream with zero received bytes is retried from byte zero.');
}

async function testInvalidRangeIsRejected() {
  const fetch = createResumableFetch({
    fetchImpl: async (_url, init) => {
      if (new Headers(init.headers).has('range')) return makeResumeResponse(4, payload.length, 2);
      let sent = false;
      return new Response(new ReadableStream({
        pull(controller) {
          if (!sent) {
            sent = true;
            controller.enqueue(payload.slice(0, 4));
          } else {
            controller.error(new TypeError('simulated connection reset'));
          }
        }
      }), { headers: { 'content-length': String(payload.length), etag: '"model-v1"' } });
    },
    maxRetries: 1,
    requestTimeoutMs: 1000,
    idleTimeoutMs: 1000,
    baseDelayMs: 1,
    maxDelayMs: 2
  });

  const response = await fetch('https://huggingface.co/example/bad-range.bin');
  await assert.rejects(() => response.arrayBuffer(), /invalid byte range/i);
  console.log('PASS incorrect Content-Range is rejected; partial model data is not accepted.');
}

async function testMetadataRangeIsNotWrapped() {
  let calls = 0;
  let cacheMode;
  const fetch = createResumableFetch({
    fetchImpl: async (_url, init) => {
      calls++;
      cacheMode = init.cache;
      assert.equal(new Headers(init.headers).get('range'), 'bytes=0-0');
      return new Response(Uint8Array.of(0), {
        status: 206,
        headers: { 'content-range': 'bytes 0-0/12', 'content-length': '1' }
      });
    },
    requestTimeoutMs: 1000,
    idleTimeoutMs: 1000,
    baseDelayMs: 1,
    maxDelayMs: 2
  });

  const response = await fetch('https://huggingface.co/example/model.bin', {
    headers: { Range: 'bytes=0-0' },
    cache: 'force-cache'
  });
  assert.equal(response.status, 206);
  assert.equal((await response.arrayBuffer()).byteLength, 1);
  assert.equal(calls, 1);
  assert.equal(cacheMode, 'no-store',
    'The Range: bytes=0-0 metadata probe must force cache: no-store, even if the caller requested cache.');
  console.log('PASS metadata Range request preserves its byte range and bypasses Chromium HTTP cache.');
}

async function testRelativeUrlDiagnostics() {
  const events = [];
  const fetch = createResumableFetch({
    fetchImpl: async () => new Response(payload, {
      status: 200,
      headers: { 'content-length': String(payload.length) }
    }),
    onEvent: e => events.push(e),
    maxRetries: 1,
    requestTimeoutMs: 1000,
    idleTimeoutMs: 1000,
    baseDelayMs: 1,
    maxDelayMs: 2
  });

  const response = await fetch('/models/Xenova/multilingual-e5-small/onnx/model_quantized.onnx');
  assert.deepEqual(await asArray(response), payload);
  const reqEvent = events.find(e => e.status === 'network_request');
  const resEvent = events.find(e => e.status === 'network_response');
  assert.equal(reqEvent?.file, 'model_quantized.onnx',
    'Relative model URLs must report their filename instead of "model asset".');
  assert.equal(resEvent?.file, 'model_quantized.onnx');
  assert.notEqual(resEvent?.finalHost, 'unknown');
  console.log('PASS relative model URLs resolve filename and host cleanly in diagnostics.');
}

await testTransientHttpRetry();
await testInterruptedStreamResumesAtExactByte();
await testIdleStreamResumes();
await testInvalidRangeIsRejected();
await testMetadataRangeIsNotWrapped();
await testRelativeUrlDiagnostics();
console.log('PASS all Sally E5 resumable-download tests.');