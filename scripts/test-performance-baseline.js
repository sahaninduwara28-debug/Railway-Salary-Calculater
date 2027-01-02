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
assert.equal(perf.version, '1.0.0');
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
  longTaskObserver.callback({ getEntries: () => [{ duration: 77 }] });
  eventObserver.callback({ getEntries: () => [{ name: 'click', duration: 88 }, { name: 'pointerdown', duration: 12 }] });
  shiftObserver.callback({ getEntries: () => [{ value: 0.12, hadRecentInput: false }, { value: 0.50, hadRecentInput: true }] });
  paintObserver.callback({ getEntries: () => [{ name: 'first-contentful-paint', startTime: 61 }] });
  listeners.load();
  listeners['document:DOMContentLoaded']();
  listeners['salarypro:state-ready']();

  const report = perf.getReport();
  const byName = name => report.operations.find(item => item.name === name);
  assert.equal(byName('function.calculate').count, 1);
  assert.equal(byName('function.calculate').averageMs, 18);
  assert.equal(byName('function.render').maxMs, 70);
  assert.equal(byName('function.load').count, 1);
  assert.equal(byName('function.fail').errorCount, 1);
  assert.equal(byName('function.reject').errorCount, 1);
  assert.equal(byName('browser.long_task').count, 1);
  assert.equal(byName('browser.event.click').count, 1);
  assert.equal(report.layoutShiftScore, 0.12);
  assert.equal(report.lifecycle['paint.first-contentful-paintMs'], 61);
  assert.equal(report.lifecycle['navigation.loadEventMs'], 190);
  assert.equal(report.lifecycle['app.testReadyMs'], 222);
  assert.ok(report.memory.usedJSHeapSizeMB > 11);
  assert.equal(byName('test.bounded_samples').recentSampleCount, 48);
  assert.equal(report.privacy.userContentCaptured, false);
  assert.equal(report.privacy.salaryOrAttendanceDataCaptured, false);

  const encoded = JSON.stringify(report);
  assert.ok(!encoded.includes('expected test error'));
  assert.ok(!encoded.includes('expected async test error'));

  perf.setEnabled(false);
  perf.record('test.disabled', 999);
  assert.equal(perf.getReport().operations.some(item => item.name === 'test.disabled'), false);
  perf.setEnabled(true);
  perf.clear();
  assert.equal(perf.getReport().operations.length, 0);

  assert.ok(html.includes('<script src="./salary-pro-performance.js"></script>'),
    'Performance module must load before the main application inline script.');
  assert.ok(html.includes("SalaryProPerformance?.instrument?.(window"),
    'The application must instrument key startup, screen, calculation and Sally functions.');
  assert.ok(sw.includes("'./salary-pro-performance.js'"),
    'Performance module must be included in the offline app shell.');
  assert.ok(html.includes('onclick="exportPerformanceBaseline()"'), 'Developer Diagnostics must expose a performance report download action.');
  const exportStart = html.indexOf('async function exportPerformanceBaseline(){');
  const exportEnd = html.indexOf('\\nasync function copyPerformanceBaseline(){', exportStart);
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
  console.log('PASS Long Tasks, Event Timing, CLS, Paint, Navigation and optional memory are reported.');
  console.log('PASS app startup, screen rendering, calculation and Sally entry points are instrumented.');
})().catch(error => { console.error(error); process.exitCode = 1; });
