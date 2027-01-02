'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const modulePath = path.join(root, 'www', 'salary-pro-performance.js');
const source = fs.readFileSync(modulePath, 'utf8');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'www', 'sw.js'), 'utf8');

let now = 100;
const observers = [];
const scheduledTimers = [];
const diagnosticWarnings = [];
const listeners = {};
class MockPerformanceObserver {
  constructor(callback) { this.callback = callback; observers.push(this); }
  observe(options) { this.options = options; }
  disconnect() {}
}
const context = {
  performance: {
    now: () => now,
    memory: { usedJSHeapSize: 12 * 1048576, totalJSHeapSize: 20 * 1048576, jsHeapSizeLimit: 128 * 1048576 },
    getEntriesByType: type => type === 'navigation' ? [{
      responseStart: 40, domInteractive: 120, domContentLoadedEventEnd: 150, loadEventEnd: 190, duration: 190
    }] : []
  },
  PerformanceObserver: MockPerformanceObserver,
  URL,
  setTimeout: callback => { scheduledTimers.push(callback); return scheduledTimers.length; },
  clearTimeout: () => {},
  SalaryProDiagnostics: { record: (...args) => diagnosticWarnings.push(args) },
  document: {
    hidden: false,
    addEventListener: (name, callback) => { listeners['document:' + name] = callback; }
  },
  addEventListener: (name, callback) => { listeners[name] = callback; },
  Date, Math, Number, String, Object, Array, Promise
};
vm.createContext(context);
vm.runInContext(source, context, { filename: 'salary-pro-performance.js' });

const perf = context.SalaryProPerformance;
assert.ok(perf, 'Performance baseline API must be exposed.');
assert.equal(perf.version, '1.3.0');
assert.equal(perf.isEnabled(), true);

const target = {
  calculate(value) { now += 18; return value + 1; },
  render() { now += 70; return 'rendered'; },
  async load() { now += 24; return 'loaded'; },
  fail() { now += 12; throw new Error('expected test error'); },
  async reject() { now += 15; throw new Error('expected async test error'); }
};
assert.equal(perf.instrument(target, ['calculate', 'render', 'load', 'fail', 'reject', 'missing']), 5);
assert.equal(target.calculate(4), 5);
assert.equal(target.render(), 'rendered');
(async () => {
  assert.equal(await target.load(), 'loaded');
  assert.throws(() => target.fail(), /expected test error/);
  await assert.rejects(target.reject(), /expected async test error/);
  const stageValue = await perf.measureAsync('test.stage', async () => { now += 35; return 42; });
  assert.equal(stageValue, 42);
  await assert.rejects(perf.measureAsync('test.stage_failure', async () => { now += 20; throw new Error('stage failed'); }), /stage failed/);

  for (let i = 0; i < 60; i++) {
    now += 1;
    perf.record('test.bounded_samples', i, 'ok');
  }
  perf.recordValue('test.value_metric', 23);
  perf.recordLifecycle('app.testReadyMs', 222);

  const longTaskObserver = observers.find(item => item.options?.type === 'longtask');
  const eventObserver = observers.find(item => item.options?.type === 'event');
  const shiftObserver = observers.find(item => item.options?.type === 'layout-shift');
  const paintObserver = observers.find(item => item.options?.type === 'paint');
  assert.ok(longTaskObserver && eventObserver && shiftObserver && paintObserver,
    'Long task, event, layout shift and paint observers must be installed.');
  longTaskObserver.callback({ getEntries: () => [{
    startTime: 30, duration: 77,
    attribution: [{ name: 'self', containerType: 'window', containerName: 'salary-pro', containerId: 'app-shell' }]
  }] });
  eventObserver.callback({ getEntries: () => [
    { interactionId: 42, name: 'pointerdown', startTime: 10, processingStart: 90, processingEnd: 110, duration: 180,
      target: { closest: () => ({ tagName: 'BUTTON', id: 'open-settings', getAttribute: name => ({ role: 'button', 'data-action': 'open-settings', onclick: 'openSettingsPage()' })[name] || '' }) } },
    { interactionId: 42, name: 'click', startTime: 20, processingStart: 40, processingEnd: 60, duration: 100,
      target: { closest: () => ({ tagName: 'BUTTON', id: 'other-action', getAttribute: name => ({ onclick: 'otherAction()' })[name] || '' }) } },
    { interactionId: 43, name: 'click', startTime: 40, processingStart: 50, processingEnd: 60, duration: 90,
      target: { closest: () => ({ tagName: 'BUTTON', id: 'employee-73979', getAttribute: name => ({ onclick: 'editEntry()' })[name] || '' }) } },
    { name: 'pointerover', startTime: 30, processingStart: 40, processingEnd: 45, duration: 70 }
  ] });
  const longFrameObserver = observers.find(item => item.options?.type === 'long-animation-frame');
  assert.ok(longFrameObserver, 'Long Animation Frame observer must be installed when supported.');
  longFrameObserver.callback({ getEntries: () => [{
    duration: 240, blockingDuration: 182, renderStart: 120, styleAndLayoutStart: 210,
    scripts: [{
      duration: 175, invokerType: 'event-listener', invoker: 'click',
      sourceURL: 'https://salarypro.example/assets/index.js?secret=do-not-export',
      sourceFunctionName: 'renderCore', sourceCharPosition: 1234
    }]
  }] });
  longFrameObserver.callback({ getEntries: () => Array.from({ length: 30 }, (_, i) => ({
    duration: 50 + i, blockingDuration: 0, renderStart: 300 + i, styleAndLayoutStart: 301 + i, scripts: []
  })) });
  shiftObserver.callback({ getEntries: () => [{ value: 0.12, hadRecentInput: false }, { value: 0.50, hadRecentInput: true }] });
  paintObserver.callback({ getEntries: () => [{ name: 'first-contentful-paint', startTime: 61 }] });
  listeners.load();
  listeners['document:DOMContentLoaded']();
  listeners['salarypro:state-ready']();
  while (scheduledTimers.length) scheduledTimers.shift()();

  const report = perf.getReport();
  const byName = name => report.operations.find(item => item.name === name);
  assert.equal(byName('function.calculate').count, 1);
  assert.equal(byName('function.calculate').averageMs, 18);
  assert.equal(byName('function.render').maxMs, 70);
  assert.equal(byName('function.load').count, 1);
  assert.equal(byName('function.fail').errorCount, 1);
  assert.equal(byName('function.reject').errorCount, 1);
  assert.equal(byName('browser.long_task').count, 1);
  assert.equal(report.longTaskSamples.length, 1);
  assert.equal(report.longTaskSamples[0].startTimeMs, 30);
  assert.equal(report.longTaskSamples[0].attribution[0].containerName, 'salary-pro');
  assert.equal(report.interactionSamples[0].inputBlockingTasks[0].overlapMs, 60);
  assert.equal(report.interactionSamples[0].processingBlockingTasks[0].overlapMs, 17);
  assert.equal(report.interactionSamples[1].inputBlockingTasks[0].overlapMs, 10);

  assert.equal(byName('browser.interaction.duration').count, 2);
  assert.equal(byName('browser.interaction.duration').averageMs, 135);
  assert.equal(byName('browser.interaction.input_delay').averageMs, 45);
  assert.equal(byName('browser.interaction.processing').averageMs, 15);
  assert.equal(byName('browser.interaction.presentation_delay').averageMs, 75);
  assert.equal(byName('browser.event.click'), undefined);
  assert.equal(byName('browser.long_animation_frame').maxMs, 240);
  assert.equal(byName('stage.test.stage').averageMs, 35);
  assert.equal(byName('stage.test.stage_failure').errorCount, 1);
  assert.equal(report.interactionSamples.length, 2);
  assert.equal(report.interactionSamples[0].name, 'pointerdown');
  assert.equal(report.interactionSamples[0].startTimeMs, 10);
  assert.equal(report.interactionSamples[0].targetTag, 'BUTTON');
  assert.equal(report.interactionSamples[0].targetId, 'open-settings');
  assert.equal(report.interactionSamples[0].targetAction, 'open-settings');
  assert.equal(report.interactionSamples[0].targetHandler, 'openSettingsPage');
  assert.equal(report.interactionSamples[1].targetId, '', 'Long/dynamic record IDs must not be exported as UI identifiers.');
  assert.equal(report.longAnimationFrames.length, 31, 'Long Animation Frame detail must retain the matching recent 48-sample window.');
  assert.equal(report.longAnimationFrames[0].scripts[0].functionName, 'renderCore');
  assert.ok(!JSON.stringify(report).includes('do-not-export'));
  assert.equal(report.capabilities.eventTiming, true);
  assert.equal(report.capabilities.longAnimationFrames, true);
  assert.equal(diagnosticWarnings.length, 0, 'Observed browser timing events and short failures must not create warning spam.');
  assert.ok(source.includes("observe('long-animation-frame'"), 'Long Animation Frame attribution must be captured when supported.');
  assert.ok(source.includes("browser.interaction.duration"), 'Event Timing must be aggregated by interaction rather than raw pointer events.');
  assert.ok(source.includes("status!=='observed'"), 'Observed timing samples must not flood Developer Diagnostics with warnings.');
  assert.ok(html.includes("measureFirebaseImport('app_sdk_import'"), 'Firebase core SDK import must be measured separately.');
  assert.ok(html.includes("measureFirebaseImport('auth_sdk_import'"), 'Firebase Auth SDK import must be measured separately.');
  assert.ok(html.includes("measureFirebaseImport('firestore_sdk_import'"), 'Firestore SDK import must be measured separately.');
  assert.ok(html.includes("measureFirebaseImport('functions_sdk_import'"), 'Functions SDK import must be measured separately.');
  assert.ok(html.includes("measure('firebase.ai_sdk_import',importAI)"), 'Firebase AI SDK import must be measured separately.');
  assert.ok(html.includes("measureFirebaseImport('app_check_sdk_import'"), 'App Check SDK import must be measured separately.');
  assert.ok(html.includes("'stage.firebase.app_check_initialization'"), 'Native/web App Check initialization must be timed.');
  assert.ok(html.includes("'stage.firebase.auth_firestore_init'"), 'Auth and Firestore initialization must be timed.');
  assert.ok(html.includes("'stage.firebase.auth_state_restore'"), 'Firebase auth-state restoration must be timed.');
  assert.ok(html.includes("'stage.sally.runtime_import'"), 'Sally E5 runtime import must be timed separately.');
  assert.ok(html.includes("'stage.sally.model_prepare'"), 'Sally E5 model preparation must be timed separately.');
  assert.ok(html.includes("'sallyRunE5DemoSearch'"), 'The Sally E5 search operation must be instrumented.');
  assert.equal(report.layoutShiftScore, 0.12);
  assert.equal(report.lifecycle['paint.first-contentful-paintMs'], 61);
  assert.equal(report.lifecycle['navigation.loadEventMs'], 190);
  assert.equal(report.lifecycle['app.testReadyMs'], 222);
  assert.ok(report.memory.usedJSHeapSizeMB > 11);
  assert.equal(report.capabilities.memory, true, 'Memory capability must agree with the included heap snapshot.');
  assert.equal(byName('test.bounded_samples').recentSampleCount, 48);
  assert.equal(report.privacy.userContentCaptured, false);
  assert.equal(report.privacy.salaryOrAttendanceDataCaptured, false);

  const encoded = JSON.stringify(report);
  assert.ok(!encoded.includes('expected test error'));
  assert.ok(!encoded.includes('expected async test error'));
  assert.ok(!encoded.includes('do-not-export'));

  perf.setEnabled(false);
  perf.record('test.disabled', 999);
  assert.equal(perf.getReport().operations.some(item => item.name === 'test.disabled'), false);
  perf.setEnabled(true);
  perf.clear();
  assert.equal(perf.getReport().operations.length, 0);
  assert.equal(perf.getReport().longTaskSamples.length, 0);

  assert.ok(html.includes('<script src="./salary-pro-performance.js"></script>'),
    'Performance module must load before the main application inline script.');
  assert.ok(html.includes("SalaryProPerformance?.instrument?.(window"),
    'The application must instrument key startup, screen, calculation and Sally functions.');
  assert.ok(sw.includes("'./salary-pro-performance.js'"),
    'Performance module must be included in the offline app shell.');
  assert.ok(html.includes('onclick="exportPerformanceBaseline()"'), 'Developer Diagnostics must expose a performance report download action.');
  const exportStart = html.indexOf('async function exportPerformanceBaseline(){');
  const exportEnd = html.indexOf('async function copyPerformanceBaseline()', exportStart);
  assert.ok(exportStart >= 0 && exportEnd > exportStart, 'Performance export handler must exist as a separate async function.');
  const exportHandler = html.slice(exportStart, exportEnd);
  assert.ok(exportHandler.includes('window.Capacitor?.Plugins?.SalaryProFileExport'), 'Android performance export must use the native file bridge.');
  assert.ok(exportHandler.includes('await nativeExporter.saveTextFile('), 'Android performance report must be saved through MediaStore.');
  assert.ok(exportHandler.includes("mimeType:'application/json'"), 'Native performance export must use the JSON MIME type.');
  assert.ok(exportHandler.includes('Downloads/Salary Pro/'), 'Android performance export must identify its Downloads folder.');
  assert.ok(exportHandler.includes('downloadBlob('), 'Browser performance export must retain its download fallback.');
  assert.ok(!exportHandler.includes('clipboard?.writeText') && !exportHandler.includes('execCommand'), 'Performance download must not silently use the clipboard.');
  assert.ok(exportHandler.includes('performance.baseline.export.failed'), 'Failed performance downloads must be logged without report contents.');

  assert.ok(html.includes('onclick="copyPerformanceBaseline()"'), 'Developer Diagnostics must expose a performance report copy action.');

  console.log('PASS Salary Pro performance baseline captures bounded, privacy-safe metrics.');
  console.log('PASS sync/async success and failures are timed without changing return values.');
  console.log('PASS Long Tasks, interaction-aggregated Event Timing, Long Animation Frames, CLS, Paint, Navigation and optional memory are reported.');
  console.log('PASS app startup, screen rendering, calculation and Sally entry points are instrumented.');
})().catch(error => { console.error(error); process.exitCode = 1; });
