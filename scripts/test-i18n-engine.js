'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const i18next = require('i18next');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const i18nEntry = fs.readFileSync(path.join(root, 'src/i18n/browser-entry.js'), 'utf8');
const legacyEntry = fs.readFileSync(path.join(root, 'src/i18n/legacy-dom-translator.js'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'www', 'sw.js'), 'utf8');
const bundlePath = path.join(root, 'www', 'i18n.js');
assert.ok(fs.existsSync(bundlePath), 'The offline i18next bundle must be generated before tests.');
assert.ok(fs.statSync(bundlePath).size > 1000, 'The offline i18next bundle must not be empty or truncated.');
const en = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/locales/en/common.json'), 'utf8'));
const si = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/locales/si/common.json'), 'utf8'));

function flattenKeys(value, prefix = '') {
  return Object.entries(value).flatMap(([key, child]) => {
    const next = prefix ? prefix + '.' + key : key;
    return child && typeof child === 'object' && !Array.isArray(child)
      ? flattenKeys(child, next)
      : [next];
  }).sort();
}

async function main() {
  assert.deepEqual(flattenKeys(si), flattenKeys(en),
    'English and Sinhala resource files must contain exactly the same translation keys.');

  const instance = i18next.createInstance();
  await instance.init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: { translation: en }, si: { translation: si } },
    defaultNS: 'translation',
    ns: ['translation'],
    interpolation: { escapeValue: false },
    returnNull: false
  });

  assert.equal(instance.t('navigation.home'), 'Home');
  await instance.changeLanguage('si');
  assert.equal(instance.t('navigation.home'), 'මුල් පිටුව');
  assert.equal(instance.t('settings.items.salary'), 'වැටුප් සහ නිවාඩු');
  assert.equal(instance.t('settings.pages.minutes5'), 'මිනිත්තු 5');
  await instance.changeLanguage('en');
  assert.equal(instance.t('settings.pages.minutes5'), '5 Minutes');

  const expectedKeys = [
    'navigation.home', 'navigation.calendar', 'navigation.salary',
    'navigation.sally', 'navigation.more',
    'settings.searchLabel', 'settings.searchPlaceholder',
    'settings.items.salary', 'settings.items.appearance',
    'settings.items.calendar', 'settings.items.security',
    'settings.items.reminders', 'settings.items.data',
    'settings.items.developer', 'settings.items.updates',
    'settings.pages.minutes5', 'settings.heroDesc', 'about.openSourceLicense',
    'settings.pages.updates', 'settings.pages.updatesDesc', 'settings.pages.softwareUpdate',
    'settings.pages.updatesPublishedBy', 'settings.pages.installedVersion', 'settings.pages.latestVersion',
    'settings.pages.notChecked', 'settings.pages.tapCheckForUpdates', 'settings.pages.checkForUpdates',
    'settings.pages.downloadInstall', 'settings.pages.allowInstallPermission', 'settings.pages.continueInstallation',
    'settings.pages.downloadApkUpdate', 'settings.pages.viewReleaseDetails', 'settings.pages.releaseNotes',
    'settings.pages.noReleaseChecked', 'settings.pages.releaseNotesAppear', 'settings.pages.beforeInstalling',
    'settings.pages.beforeInstallSteps', 'settings.pages.signatureConflict', 'settings.pages.updatesOfflineInfo',
    'settings.badges.ready', 'settings.badges.offline', 'settings.badges.checking',
    'settings.badges.noRelease', 'settings.badges.updateAvailable', 'settings.badges.apkMissing',
    'settings.badges.upToDate', 'settings.badges.checkRelease', 'settings.badges.checkFailed'
  ];
  for (const key of expectedKeys) {
    assert.ok(instance.exists(key, { lng: 'en' }), 'Missing English key: ' + key);
    assert.ok(instance.exists(key, { lng: 'si' }), 'Missing Sinhala key: ' + key);
  }

  const nav = html.match(/<nav id="mainBottomNav"[\s\S]*?<\/nav>/)?.[0] || '';
  assert.ok(nav, 'Main bottom navigation must exist.');
  for (const key of ['navigation.home', 'navigation.calendar', 'navigation.salary', 'navigation.sally', 'navigation.more']) {
    assert.ok(nav.includes('data-i18n="' + key + '"'), 'Navigation is missing key: ' + key);
  }

  for (const key of expectedKeys.filter(key => key.startsWith('settings.') && !key.startsWith('settings.badges.'))) {
    assert.ok(html.includes('data-i18n="' + key + '"') ||
      html.includes('data-i18n-placeholder="' + key + '"') ||
      html.includes('data-i18n-aria-label="' + key + '"'),
      'Settings UI is not wired to translation key: ' + key);
  }

  assert.ok(html.includes("const key='settings.badges.'+salaryProUpdateBadgeState"),
    'App Updates status badges must resolve their localized keys through i18next.');
  for (const state of ['ready','offline','checking','noRelease','updateAvailable','apkMissing','upToDate','checkRelease','checkFailed']) {
    assert.ok(html.includes("'" + state + "'"), 'App Updates badge state is not wired: ' + state);
  }

  assert.ok(i18nEntry.includes('const indexedElements = new Set();') && i18nEntry.includes('function applyIndexed()'),
    'The i18next runtime must retain a small index of keyed elements for later language switches.');
  const changeStart = i18nEntry.indexOf('async function changeLanguage(language)');
  const changeEnd = i18nEntry.indexOf('\nfunction locale()', changeStart);
  const changeBody = i18nEntry.slice(changeStart, changeEnd);
  assert.ok(changeBody.includes('applyIndexed();') && !changeBody.includes('apply(document)'),
    'Language switching must not re-query every keyed element in the full document.');
  assert.ok(i18nEntry.includes('function registerSubtree(root = document)'),
    'New dynamic i18next content must register only its inserted subtree.');
  assert.ok(legacyEntry.includes('function indexBatch(deadline)') && legacyEntry.includes('requestIdleCallback'),
    'Legacy Sinhala DOM indexing must run incrementally during idle periods.');
  assert.ok(legacyEntry.includes('function reindexTextNode(node)') && legacyEntry.includes('function reindexAttributeElement(element,attributeName)'),
    'App-generated text and attribute changes must refresh their translation originals safely.');
  assert.ok(legacyEntry.includes('[data-i18n-dynamic=\"true\"]') && legacyEntry.includes('[data-i18n]'),
    'Legacy translations must not overwrite i18next-managed or dynamic user/update content.');

  assert.ok(html.includes('<script src="./i18n.js"></script>'),
    'The locally bundled translation runtime must be loaded by the app.');
  assert.ok(html.includes('<script src="./salary-pro-legacy-language.js"></script>'),
    'The incremental legacy translator must be loaded before the main app script.');
  assert.ok(serviceWorker.includes("'./salary-pro-legacy-language.js'"),
    'The incremental translator must be cached for offline app startup.');
  assert.ok(serviceWorker.includes("'./i18n.js'"),
    'The translation runtime must be included in the offline app shell.');
  assert.ok(serviceWorker.includes("'./licenses/i18next-MIT.txt'"),
    'The i18next license notice must be available in the offline app shell.');
  assert.ok(html.includes('href="./licenses/i18next-MIT.txt"'),
    'The About Us screen must link to the third-party license notice.');
  assert.ok(html.includes("SalaryProI18n?.locale?.()"),
    'The calendar and live clock must use the selected app language locale.');
  assert.ok(html.includes('SalaryProI18n?.changeLanguage(lang)'),
    'The existing language toggle must update the i18next runtime.');
  assert.match(html, /function updateUiText\(id,value\)[\s\S]*?removeAttribute\('data-i18n'\)[\s\S]*?setAttribute\('data-i18n-dynamic','true'\)/,
    'Dynamic update status and release-note values must not be overwritten by the static translation layer.');
  assert.ok(html.includes("node.parentElement?.closest?.('[data-i18n-dynamic=\"true\"]')"),
    'The legacy English text restoration must leave dynamic update values untouched.');
  assert.ok(legacyEntry.includes('[data-i18n-dynamic="true"]') && legacyEntry.includes('[data-i18n]'),
    'The incremental legacy Sinhala translator must leave dynamic update values and i18next-managed elements untouched.');

  const locale = new Intl.NumberFormat('si-LK').format(12345);
  assert.ok(locale.length > 0, 'The runtime must support locale-aware number formatting.');

  console.log('PASS: English and Sinhala resources have matching translation keys.');
  console.log('PASS: i18next switches both languages and resolves Settings translations.');
  console.log('PASS: navigation and Settings screens are connected to stable translation keys.');
  console.log('PASS: locally bundled translation runtime is included in the offline shell.');
  console.log('PASS: Sinhala locale formatting is available through Intl.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
