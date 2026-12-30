const RETRYABLE_HTTP = new Set([408, 425, 429, 500, 502, 503, 504]);

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function responseLength(response, fallback) {
  // ModelRegistry's one-byte Range metadata reports the uncompressed file
  // size. Prefer it because Fetch transparently decodes content encodings.
  const expected = Number(fallback);
  if (Number.isFinite(expected) && expected > 0) return expected;

  const encoding = String(response.headers.get('content-encoding') || '').toLowerCase();
  if (encoding && encoding !== 'identity') return null;

  const header = Number.parseInt(response.headers.get('content-length') || '', 10);
  return Number.isFinite(header) && header >= 0 ? header : null;
}

function safeBaseUrl() {
  if (typeof document !== 'undefined' && document.baseURI) return document.baseURI;
  if (typeof globalThis.location !== 'undefined' && globalThis.location.href) return globalThis.location.href;
  return 'https://localhost/';
}

function resourceName(input) {
  try {
    const raw = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    const url = new URL(raw, safeBaseUrl());
    const name = url.pathname.split('/').filter(Boolean).pop() || url.hostname;
    return decodeURIComponent(name).slice(0, 100);
  } catch (_) {
    return 'model asset';
  }
}

function retryDelay(response, attempt, baseDelayMs, maxDelayMs) {
  const retryAfter = response?.headers?.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const dateDelay = Number.isFinite(seconds)
      ? seconds * 1000
      : Math.max(0, Date.parse(retryAfter) - Date.now());
    if (Number.isFinite(dateDelay) && dateDelay > 0) {
      return Math.min(maxDelayMs, Math.max(baseDelayMs, dateDelay));
    }
  }
  return Math.min(maxDelayMs, baseDelayMs * (2 ** Math.max(0, attempt)));
}

/**
 * Adds bounded transient-request retry and byte-range recovery to the
 * Fetch implementation used by Transformers.js. The response remains a
 * streaming Response; the full model is never duplicated in a second JS
 * buffer. Partial bodies are never returned as successful responses.
 */
export function createResumableFetch({
  fetchImpl = globalThis.fetch.bind(globalThis),
  onEvent = () => {},
  getExpectedSize = () => null,
  maxRetries = 3,
  requestTimeoutMs = 45000,
  idleTimeoutMs = 45000,
  baseDelayMs = 800,
  maxDelayMs = 12000
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('A Fetch-compatible function is required.');
  }

  const emit = event => {
    try { onEvent({ resource: 'model asset', ...event }); } catch (_) { /* Diagnostics must not break downloads. */ }
  };

  return async function resumableFetch(input, init = {}) {
    const method = String(init.method || (
      typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET'
    )).toUpperCase();
    const initialHeaders = new Headers(
      typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined
    );
    new Headers(init.headers || undefined).forEach((value, key) => initialHeaders.set(key, value));

    // ModelRegistry uses a one-byte Range GET for metadata. Keep that response
    // intact; retry the request if the network itself returns a transient error.
    const isMetadataRange = initialHeaders.has('range');
    const isGet = method === 'GET';
    const resource = resourceName(input);
    const expectedFromRegistry = (() => {
      try { return getExpectedSize(input); } catch (_) { return null; }
    })();

    async function requestWithRetry(rangeStart = null, validator = null) {
      let lastError = null;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (init.signal?.aborted) {
          throw init.signal.reason || new Error('Model download was cancelled.');
        }

        const headers = new Headers(initialHeaders);
        if (rangeStart !== null) {
          headers.set('Range', 'bytes=' + rangeStart + '-');
          if (validator) headers.set('If-Range', validator);
        }

        const controller = new AbortController();
        const relayAbort = () => controller.abort(init.signal?.reason || new Error('Model download was cancelled.'));
        if (init.signal) init.signal.addEventListener('abort', relayAbort, { once: true });

        let headerTimer = null;
        let timedOut = false;
        const cleanup = () => {
          if (headerTimer !== null) clearTimeout(headerTimer);
          if (init.signal) init.signal.removeEventListener('abort', relayAbort);
        };

        try {
          emit({
            status: 'network_request',
            file: resource,
            attempt: attempt + 1,
            maxAttempts: maxRetries + 1,
            phase: rangeStart === null ? 'full' : 'resume',
            rangeStart,
            expectedBytes: expectedFromRegistry
          });
          headerTimer = setTimeout(() => {
            timedOut = true;
            controller.abort(new Error('The model server did not respond before the request timeout.'));
          }, requestTimeoutMs);

          // Transformers.js ModelRegistry.get_file_metadata() probes files with
          // Range: bytes=0-0. Chromium can store that 206 partial response in
          // its HTTP cache under the same URL and later serve it to the full
          // model GET as if it were complete (Chromium issue 490137346).
          // Bypass the browser HTTP cache for model GETs; Transformers.js'
          // separate Cache API (env.useBrowserCache) remains enabled.
          const response = await fetchImpl(input, {
            ...init,
            method,
            headers,
            cache: method === 'GET' ? 'no-store' : init.cache,
            signal: controller.signal
          });
          if (headerTimer !== null) clearTimeout(headerTimer);
          headerTimer = null;
          emit({
            status: 'network_response',
            file: resource,
            attempt: attempt + 1,
            httpStatus: response.status,
            contentLength: response.headers.get('content-length'),
            contentEncoding: response.headers.get('content-encoding') || 'identity',
            acceptRanges: response.headers.get('accept-ranges') || 'not advertised',
            contentRange: response.headers.get('content-range'),
            redirected: response.redirected === true,
            finalHost: (() => { try { return new URL(response.url, safeBaseUrl()).host; } catch (_) { return 'unknown'; } })()
          });

          if (RETRYABLE_HTTP.has(response.status) && attempt < maxRetries) {
            const delay = retryDelay(response, attempt, baseDelayMs, maxDelayMs);
            await response.body?.cancel().catch(() => {});
            cleanup();
            emit({
              status: 'network_retry',
              phase: rangeStart === null ? 'request' : 'resume_request',
              file: resource,
              attempt: attempt + 1,
              maxAttempts: maxRetries + 1,
              httpStatus: response.status,
              delayMs: delay
            });
            await wait(delay);
            continue;
          }

          return { response, controller, cleanup };
        } catch (error) {
          cleanup();
          if (init.signal?.aborted) throw init.signal.reason || error;
          lastError = error;
          if (attempt >= maxRetries) break;

          const delay = retryDelay(null, attempt, baseDelayMs, maxDelayMs);
          emit({
            status: 'network_retry',
            phase: rangeStart === null ? 'request' : 'resume_request',
            file: resource,
            attempt: attempt + 1,
            maxAttempts: maxRetries + 1,
            delayMs: delay,
            message: String(error?.message || error).slice(0, 180),
            timedOut
          });
          await wait(delay);
        }
      }

      const message = 'Model download request failed after ' + (maxRetries + 1) + ' attempts for ' + resource +
        ': ' + String(lastError?.message || lastError || 'transient HTTP response').slice(0, 220);
      emit({
        status: 'network_request_failed',
        file: resource,
        attempts: maxRetries + 1,
        message
      });
      throw new Error(message, { cause: lastError || undefined });
    }

    const first = await requestWithRetry();
    const firstResponse = first.response;

    if (!isGet || isMetadataRange || firstResponse.status !== 200 || !firstResponse.body) {
      first.cleanup();
      return firstResponse;
    }

    const knownSize = responseLength(firstResponse, expectedFromRegistry);
    const encoding = String(firstResponse.headers.get('content-encoding') || '').toLowerCase();
    const canUseRanges = !encoding || encoding === 'identity';
    const initialEtag = firstResponse.headers.get('etag') || null;
    let reader = firstResponse.body.getReader();
    let activeController = first.controller;
    let activeCleanup = first.cleanup;
    let loaded = 0;
    let resumeAttempts = 0;
    let finished = false;
    let lastChunkEventAt = Date.now();
    let lastChunkEventLoaded = 0;

    // Transformers.js allocates its destination buffer from Content-Length.
    // Prefer the Hub's uncompressed Range metadata if it is available.
    const outputHeaders = new Headers(firstResponse.headers);
    if (knownSize !== null && canUseRanges) {
      outputHeaders.set('content-length', String(knownSize));
    }

    async function readWithIdleTimeout() {
      let timer = null;
      try {
        return await Promise.race([
          reader.read(),
          new Promise((_, reject) => {
            timer = setTimeout(() => {
              const error = new Error(
                'No model download data arrived for ' + idleTimeoutMs + ' ms.'
              );
              activeController.abort(error);
              reject(error);
            }, idleTimeoutMs);
          })
        ]);
      } finally {
        if (timer !== null) clearTimeout(timer);
      }
    }

    async function resumeAfterFailure(originalError) {
      if (!canUseRanges || resumeAttempts >= maxRetries) {
        throw new Error(
          'Model download stopped for ' + resource + ' after ' + loaded +
          (knownSize === null ? ' bytes' : ' of ' + knownSize + ' bytes') +
          '. Automatic byte-range recovery is unavailable or exhausted: ' +
          String(originalError?.message || originalError).slice(0, 220),
          { cause: originalError }
        );
      }

      resumeAttempts++;
      emit({
        status: 'network_resume',
        file: resource,
        loaded,
        total: knownSize,
        attempt: resumeAttempts,
        maxAttempts: maxRetries,
        message: 'Resuming the interrupted model file from the last received byte.'
      });

      await reader.cancel().catch(() => {});
      activeController.abort(originalError);
      activeCleanup();

      const resumeFrom = loaded > 0 ? loaded : null;
      const resumed = await requestWithRetry(resumeFrom, initialEtag);
      const requiredStatus = resumeFrom === null ? 200 : 206;
      if (resumed.response.status !== requiredStatus) {
        await resumed.response.body?.cancel().catch(() => {});
        resumed.cleanup();
        throw new Error(
          resumeFrom === null
            ? 'The model host could not restart the model request (HTTP ' + resumed.response.status + ').'
            : 'The model host did not honour the resume request (HTTP ' + resumed.response.status + '). The partial file was rejected; retry the model download.'
        );
      }

      const contentRange = resumed.response.headers.get('content-range');
      if (resumeFrom !== null && contentRange) {
        const match = contentRange.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
        if (!match || Number(match[1]) !== resumeFrom) {
          await resumed.response.body?.cancel().catch(() => {});
          resumed.cleanup();
          throw new Error('The model host returned an invalid byte range while resuming the download.');
        }
        if (knownSize !== null && match[3] !== '*' && Number(match[3]) !== knownSize) {
          await resumed.response.body?.cancel().catch(() => {});
          resumed.cleanup();
          throw new Error('The model file size changed during download; partial data was rejected.');
        }
      }

      const nextEtag = resumed.response.headers.get('etag');
      if (initialEtag && nextEtag && initialEtag !== nextEtag) {
        await resumed.response.body?.cancel().catch(() => {});
        resumed.cleanup();
        throw new Error('The model file changed during download; partial data was rejected.');
      }

      if (!resumed.response.body) {
        resumed.cleanup();
        throw new Error('The model host returned an empty response while resuming the download.');
      }

      reader = resumed.response.body.getReader();
      activeController = resumed.controller;
      activeCleanup = resumed.cleanup;
      emit({
        status: 'network_resumed',
        file: resource,
        loaded,
        total: knownSize,
        attempt: resumeAttempts,
        maxAttempts: maxRetries
      });
    }

    const stream = new ReadableStream({
      async pull(output) {
        if (finished) return;

        while (!finished) {
          try {
            const item = await readWithIdleTimeout();
            if (item.done) {
              if (knownSize !== null && loaded < knownSize) {
                throw new Error('The server closed the model file before all expected bytes arrived.');
              }
              if (knownSize !== null && loaded > knownSize) {
                throw new Error('The server sent more bytes than the model manifest declared.');
              }
              finished = true;
              activeCleanup();
              emit({status:'network_stream_complete',file:resource,loaded,total:knownSize});
              output.close();
              return;
            }

            const chunk = item.value instanceof Uint8Array ? item.value : new Uint8Array(item.value);
            if (chunk.byteLength === 0) continue;
            loaded += chunk.byteLength;
            const now = Date.now();
            if ((knownSize !== null && loaded === knownSize) ||
                loaded - lastChunkEventLoaded >= 1024 * 1024 ||
                now - lastChunkEventAt >= 1500) {
              emit({
                status: 'network_chunk',
                file: resource,
                loaded,
                total: knownSize,
                progress: knownSize ? Math.min(100, loaded / knownSize * 100) : null
              });
              lastChunkEventLoaded = loaded;
              lastChunkEventAt = now;
            }
            if (knownSize !== null && loaded > knownSize) {
              throw new Error('The server sent more bytes than the model manifest declared.');
            }
            output.enqueue(chunk);
            return;
          } catch (error) {
            if (init.signal?.aborted) {
              finished = true;
              activeCleanup();
              output.error(init.signal.reason || error);
              return;
            }
            try {
              await resumeAfterFailure(error);
            } catch (resumeError) {
              finished = true;
              activeCleanup();
              emit({
                status: 'network_resume_failed',
                file: resource,
                loaded,
                total: knownSize,
                message: String(resumeError?.message || resumeError).slice(0, 260)
              });
              output.error(resumeError);
              return;
            }
          }
        }
      },
      async cancel(reason) {
        finished = true;
        activeController.abort(reason || new Error('Model download stream cancelled.'));
        await reader.cancel(reason).catch(() => {});
        activeCleanup();
      }
    }, { highWaterMark: 1 });

    return new Response(stream, {
      status: firstResponse.status,
      statusText: firstResponse.statusText,
      headers: outputHeaders
    });
  };
}