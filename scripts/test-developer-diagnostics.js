#!/usr/bin/env node
// Local-only Developer Diagnostics regression tests. No app data or network access.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');
const settingsStart = html.indexOf('<section id="settings"');
const aboutStart = html.indexOf('<section id="about"');
const gateStart = html.indexOf('<div class="card p-4" id="developerDiagnosticsGate">');
assert(settingsStart >= 0 && aboutStart > settingsStart, 'Settings and About sections must exist');
assert(gateStart > settingsStart && gateStart < aboutStart, 'Developer Diagnostics gate must be at the bottom of Settings');
const dataManagement = html.indexOf('>Data Management<', settingsStart);
assert(dataManagement > settingsStart && gateStart > dataManagement, 'Developer Diagnostics must follow Data Management');
assert.match(html, /id="developerDiagnosticsDialog"/, 'Password-gated diagnostics dialog must exist');
assert.match(html, /id="developerDiagnosticsPasscode"[^>]*maxlength="6"/, 'Access code input must be six digits');
assert.match(html, /iterations:180000,hash:'SHA-256'/, 'Access code must be verified using a slow PBKDF2 hash');
assert.ok(html.includes('XgwbK3R217fojLPRi3wQEa6eJsYKbNl201wMjFDQiE4='), 'PBKDF2 verifier hash must be present');
assert.ok(!html.includes('091628'), 'Plain access code must never be embedded in the shipped app');
assert.match(html, /developerDiagnosticsFailures>=5/, 'Repeated invalid access attempts must be rate-limited');
assert.match(html, /Download ChatGPT JSON/, 'ChatGPT-ready JSON export must exist');
assert.match(html, /Logs are not uploaded automatically/, 'Diagnostics must remain local unless manually exported');
assert.match(html, /id="securityStorageNotice"/,
  'Security Center must explain when the Master Password vault is disabled.');
assert.match(html, /PIN and biometrics lock app access only; they do not encrypt stored records/i,
  'App Lock must not be presented as at-rest encryption.');
assert.match(html, /salaryProRecoveryRaw/,
  'The storage audit must keep the raw recovery copy explicitly visible for review.');
assert.match(html, /This is not proof of a crash/, 'Session shutdown warnings must explain they are not crash confirmation');

const moduleStart = html.indexOf('/* ===== Developer diagnostics: local-only');
const moduleEnd = html.indexOf('const SALLY_GEMINI_MODEL', moduleStart);
assert(moduleStart >= 0 && moduleEnd > moduleStart, 'Diagnostics runtime module must exist');
const source = html.slice(moduleStart, moduleEnd);

const store = new Map();
const listeners = {};
const localStorage = {
  getItem: key => store.has(key) ? store.get(key) : null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key)
};
const window = {
  localStorage,
  crypto: { randomUUID: () => 'test-session-id' },
  Capacitor: { getPlatform: () => 'android' },
  addEventListener: (name, callback) => { (listeners[name] ||= []).push(callback); }
};
const document = {
  documentElement: { lang: 'en' },
  querySelector: () => ({ content: '3.5.0' })
};
const navigator = { onLine: true, userAgent: 'SalaryPro-Test/1.0' };
vm.runInNewContext(source, {
  window, localStorage, document, navigator,
  Date, Math, JSON, String, Number, Array, Object, Error, Uint8Array,
  console
});

const api = window.SalaryProDiagnostics;
assert(api, 'Diagnostics API must be installed');
api.record('warn', 'app.previous_session_unclosed', { reason: 'Previous session did not record a clean page shutdown.' });
api.record('error', 'calendar.connection.failed', {
  operation: 'connect', stage: 'native-calendar-authorization', native: true,
  bridgeAvailable: true, firebaseAuthPluginAvailable: true
});
let namingReport = api.getReport();
assert(namingReport.events.some(event => event.event === 'app.previous_session_unclosed'),
  'Fixed event identifiers must not be removed by long-value privacy redaction');
const stagedFailure = namingReport.events.find(event => event.event === 'calendar.connection.failed');
assert.equal(stagedFailure.details.stage, 'native-calendar-authorization',
  'Safe diagnostic stage metadata must be preserved');
assert.equal(stagedFailure.details.native, true, 'Native platform metadata must be preserved');
api.record('info', 'calendar.history_import.succeeded', {
  monthCount: 12, eventsFound: 38, supportedEvents: 15, entries: 17,
  newEntries: 12, updatedEntries: 5, removedStale: 2, skippedEvents: 23
});
const historyImport = api.getReport().events.find(event => event.event === 'calendar.history_import.succeeded');
assert.equal(historyImport.details.monthCount, 12, 'Historical import month count must be retained');
assert.equal(historyImport.details.eventsFound, 38, 'Historical import event count must be retained');
assert.equal(historyImport.details.entries, 17, 'Historical import saved-entry count must be retained');
assert.equal(historyImport.details.skippedEvents, 23, 'Historical import skipped-event count must be retained');


api.record('info', 'test.feature.succeeded', { operation: 'test', result: 'ok', count: 1 });
api.recordError('test.feature.failed', new Error('password=hunter2 email=user@example.com Rs. 45000 account 123456789012 token=abcdefghijklmnopqrstuvwxyz1234567890'));
let report = api.getReport();
assert.equal(report.schema, 'salary-pro-diagnostics/v1');
assert.equal(report.app.platform, 'android');
assert(report.events.some(event => event.event === 'test.feature.succeeded'));
let exported = JSON.stringify(report);
assert(!exported.includes('user@example.com'), 'Email addresses must be scrubbed');
assert(!exported.includes('hunter2'), 'Password values must be scrubbed');
assert(!exported.includes('45000'), 'Currency amounts must be scrubbed');
assert(!exported.includes('123456789012'), 'Long identifiers must be scrubbed');
assert(!exported.includes('abcdefghijklmnopqrstuvwxyz1234567890'), 'Long tokens must be scrubbed');

api.recordError('test.sensitive.payroll.failed', new Error(
  'salary=66700 net pay=58320 NIC=901234567V employee_id=E12345'
));
const sensitiveDiagnostics = JSON.stringify(api.getReport());
for (const sensitiveValue of ['66700', '58320', '901234567V', 'E12345']) {
  assert(!sensitiveDiagnostics.includes(sensitiveValue),
    'Payroll amounts, old-format NIC values and employee IDs must be scrubbed from error messages and stacks');
}
report = api.getReport(); // Include the synthetic event in following event-count assertions.


const beforeDisabled = report.events.length;
api.setEnabled(false);
api.record('error', 'test.should.not.be.saved', { result: 'disabled' });
assert.equal(api.getReport().events.length, beforeDisabled, 'Disabled capture must not record subsequent events');
assert(!api.getReport().events.some(event => event.event === 'test.should.not.be.saved'));
api.setEnabled(true);

// The bounded event buffer retains only the newest 300 events.
for (let i = 0; i < 350; i++) api.record('info', 'test.buffer.' + i, { count: i });
report = api.getReport();
assert.equal(report.events.length, 300, 'Event buffer must be capped at 300 entries');
assert.equal(report.events[report.events.length - 1].event, 'test.buffer.349');
assert.equal(report.events[0].event, 'test.buffer.50');

// Global error and unhandled-rejection listeners capture technical failures.
assert(listeners.error?.length, 'Global JavaScript error listener must be registered');
assert(listeners.unhandledrejection?.length, 'Unhandled Promise rejection listener must be registered');
listeners.error[0]({ message: 'simulated error', error: new Error('Simulated runtime failure'), filename: 'app.js?secret=remove' });
listeners.unhandledrejection[0]({ reason: new Error('Simulated rejected promise') });
report = api.getReport();
assert(report.events.some(event => event.event === 'runtime.javascript_error'));
assert(report.events.some(event => event.event === 'runtime.unhandled_rejection'));
assert(!JSON.stringify(report).includes('?secret=remove'), 'URL query parameters must be removed');

// A clean pagehide marks the session as closed, avoiding false crash reports.
listeners.pagehide[0]();
const session = JSON.parse(localStorage.getItem('salaryProDiagnosticsSessionV1'));
assert.equal(session.active, false, 'Clean pagehide must mark the session as closed');

for (const requiredEvent of [
  'calendar.connection.failed',
  'calendar.import.failed',
  'cloud.sync.failed',
  'sally.cloud.request.failed',
  'backup.restore.failed',
  'attendance.entry.saved',
  'settings.salary.saved',
  'firebase.initialization.failed'
]) {
  assert(html.includes(requiredEvent), 'Expected event instrumentation: ' + requiredEvent);
}
process.stdout.write('PASS Developer Diagnostics access gate, privacy filters, bounded local storage, global error capture and feature-event coverage\n');
