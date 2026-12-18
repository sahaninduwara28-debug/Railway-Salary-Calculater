'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const start = html.indexOf('async function sallyCheckGeminiNanoAvailability(){');
const end = html.indexOf('\nfunction sallyStopCloudAI(){', start);
assert.ok(start >= 0 && end > start, 'Sally Gemini Nano availability handler must exist.');
const source = html.slice(start, end);

const forbidden = [
  'generateContent',
  'generateContentStream',
  '.download(',
  'SalaryProDiagnostics',
  'sallyChatLog',
  'state.entries',
  'state.history',
  'firebase',
  'fetch('
];
for (const value of forbidden) {
  assert.ok(!source.includes(value), 'Availability UI must not use ' + value + '.');
}

function makeHarness({status = 'AVAILABLE', native = true, plugin = true, throws = false, language = 'en'} = {}) {
  const output = {textContent: ''};
  const button = {disabled: false};
  const calls = [];
  const window = {};
  if (plugin) {
    window.SalaryProGeminiNano = {
      async checkAvailability(...args) {
        calls.push(args);
        if (throws) throw new Error('synthetic check failure');
        return {
          status,
          statusCode: status === 'AVAILABLE' ? 3 : status === 'DOWNLOADABLE' ? 1 : status === 'DOWNLOADING' ? 2 : status === 'UNAVAILABLE' ? 0 : 99,
          deviceModel: 'TECNO KM7',
          androidApiLevel: 35
        };
      }
    };
  }
  const document = {
    documentElement: {lang: language},
    getElementById(id) {
      if (id === 'sallyGeminiNanoStatus') return output;
      if (id === 'sallyGeminiNanoCheckBtn') return button;
      return null;
    }
  };
  const context = {
    document,
    window,
    isNativeCapacitor: () => native,
    console
  };
  vm.createContext(context);
  vm.runInContext(source + '\nglobalThis.testSallyNanoAvailability = sallyCheckGeminiNanoAvailability;', context);
  return {run: () => context.testSallyNanoAvailability(), output, button, calls};
}

(async () => {
  for (const status of ['AVAILABLE', 'DOWNLOADABLE', 'DOWNLOADING', 'UNAVAILABLE', 'UNKNOWN']) {
    const harness = makeHarness({status});
    await harness.run();
    assert.equal(harness.calls.length, 1, status + ' must make one native status call.');
    assert.equal(harness.calls[0].length, 0, 'The bridge must not receive prompts, payroll, or other arguments.');
    assert.match(harness.output.textContent, new RegExp(status));
    assert.match(harness.output.textContent, /TECNO KM7/);
    assert.match(harness.output.textContent, /API 35/);
    assert.equal(harness.button.disabled, false, 'The button must be re-enabled after a result.');
  }

  const downloadable = makeHarness({status: 'DOWNLOADABLE'});
  await downloadable.run();
  assert.match(downloadable.output.textContent, /not downloaded/i);
  assert.match(downloadable.output.textContent, /not download/i);

  const unavailable = makeHarness({status: 'UNAVAILABLE'});
  await unavailable.run();
  assert.match(unavailable.output.textContent, /configuration|AICore/i);

  const web = makeHarness({native: false});
  await web.run();
  assert.match(web.output.textContent, /Android APK/i);
  assert.equal(web.calls.length, 0);

  const missing = makeHarness({plugin: false});
  await missing.run();
  assert.match(missing.output.textContent, /bridge/i);

  const error = makeHarness({throws: true});
  await error.run();
  assert.match(error.output.textContent, /synthetic check failure/);
  assert.equal(error.button.disabled, false);

  const sinhala = makeHarness({status: 'AVAILABLE', language: 'si'});
  await sinhala.run();
  assert.match(sinhala.output.textContent, /Gemini Nano|උපාංගය/);

  console.log('PASS Sally Gemini Nano status UI covers all four official availability states.');
  console.log('PASS web fallback, missing native bridge, errors, Sinhala text and button lifecycle.');
  console.log('PASS the availability check sends no arguments and reads no salary/attendance data.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
