'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const functions = fs.readFileSync(path.join(__dirname, '..', 'functions', 'index.js'), 'utf8');
const start = functions.indexOf('exports.adminReadSallyAiAnalytics =');
const end = functions.indexOf('exports.startVaultTotpEnrollment =', start);
assert.ok(start >= 0 && end > start, 'Admin Sally AI analytics callable must exist.');
const analytics = functions.slice(start, end);

assert.match(
  analytics,
  /averageResponseMs:\s*totalRequests\s*\?\s*Math\.round\(totalLatencyMs\s*\/\s*totalRequests\)\s*:\s*null/,
  'Average latency must divide by all requests, including failures.'
);
assert.doesNotMatch(
  analytics,
  /averageResponseMs:\s*successCount\s*\?\s*Math\.round\(totalLatencyMs\s*\/\s*successCount\)/,
  'Average latency must not divide all-request latency by successful request count.'
);

console.log('PASS Admin Sally AI average latency uses totalRequests as its denominator.');
