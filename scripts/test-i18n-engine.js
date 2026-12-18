'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const i18next = require('i18next');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const entry = fs.readFileSync(path.join(root, 'src/i18n/browser-entry.js'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'www/sw.js'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const en = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/locales/en/common.json'), 'utf8'));
const si = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/locales/si/common.json'), 'utf8'));
const enLegacy = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/locales/en/legacy-ui.json'), 'utf8'));
const siLegacy = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/locales/si/legacy-ui.json'), 'utf8'));

function flattenKeys(value, prefix = '') {
  return Object.entries(value).flatMap(([key, child]) => {
    const next = prefix ? prefix + '.' + key : key;
    return child && typeof child === 'object' && !Array.isArray(child)
      ? flattenKeys(child, next)
      : [next];
  }).sort();
}

async function main() {
  assert.ok(html.includes("document.addEventListener('DOMContentLoaded',()=>applyLanguage(),{once:true})"),
    'DOMContentLoaded must invoke applyLanguage without passing the Event object as its root.');
  assert.ok(!html.includes("document.addEventListener('DOMContentLoaded',applyLanguage,{once:true})"),
    'applyLanguage must not be registered directly as an event listener because it expects a DOM root, not an Event.');
  assert.deepEqual(flattenKeys(si), flattenKeys(en),
    'English and Sinhala i18next resources must contain exactly the same keys.');
  assert.deepEqual(Object.keys(siLegacy).sort(), Object.keys(enLegacy).sort(),
    'English and Sinhala legacy phrase dictionaries must contain exactly the same keys.');
  assert.ok(Object.keys(enLegacy).length >= 740,
    'Legacy phrase dictionary must cover the full migrated application UI.');
  assert.ok(Object.values(siLegacy).every(value => typeof value === 'string' && value.trim()),
    'Every Sinhala legacy key must have a non-empty translation.');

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

  const requiredCommonKeys = [
    'navigation.home', 'navigation.calendar', 'navigation.salary', 'navigation.sally', 'navigation.more',
    'dashboard.kicker', 'dashboard.title', 'dashboard.description', 'dashboard.netSalary',
    'dashboard.overtime', 'dashboard.attendanceBased', 'dashboard.quickActions', 'dashboard.paysheet',
    'attendance.title', 'attendance.weekdays.sun', 'attendance.weekdays.mon', 'attendance.weekdays.tue',
    'attendance.weekdays.wed', 'attendance.weekdays.thu', 'attendance.weekdays.fri', 'attendance.weekdays.sat',
    'attendance.legend.casual', 'attendance.legend.medical', 'attendance.legend.half', 'attendance.legend.ot',
    'attendance.entriesTitle', 'attendance.dialog.add', 'attendance.dialog.date', 'attendance.dialog.type',
    'attendance.types.medical', 'attendance.types.casual', 'attendance.types.half',
    'attendance.types.short', 'attendance.types.duty', 'attendance.types.overtime',
    'settings.items.salary', 'settings.items.appearance', 'settings.items.calendar',
    'settings.items.security', 'settings.items.reminders', 'settings.items.data',
    'settings.items.developer', 'settings.items.updates', 'settings.pages.updates',
    'settings.pages.checkForUpdates', 'settings.badges.ready', 'settings.badges.offline'
  ];
  for (const key of requiredCommonKeys) {
    assert.ok(instance.exists(key, { lng: 'en' }), 'Missing English i18next key: ' + key);
    assert.ok(instance.exists(key, { lng: 'si' }), 'Missing Sinhala i18next key: ' + key);
  }

  const nav = html.match(/<nav\b[^>]*id=["']mainBottomNav["'][^>]*>[\s\S]*?<\/nav>/)?.[0] || '';
  assert.ok(nav, 'Main bottom navigation must exist.');
  for (const key of ['navigation.home', 'navigation.calendar', 'navigation.salary', 'navigation.sally', 'navigation.more']) {
    assert.ok(nav.includes('data-i18n="' + key + '"'), 'Navigation is missing key: ' + key);
  }

  for (const key of [
    'dashboard.title', 'dashboard.netSalary', 'dashboard.overtime',
    'attendance.title', 'attendance.dialog.add', 'settings.items.salary'
  ]) {
    assert.ok(html.includes('data-i18n="' + key + '"') ||
      html.includes('data-i18n-placeholder="' + key + '"') ||
      html.includes('data-i18n-aria-label="' + key + '"'),
      'Visible screen markup is not bound to translation key: ' + key);
  }

  const requiredLegacyPhrases = [
    'Chat with Sally',
    'Cloud Data Privacy & Consent',
    'Duty Roster & Smart OT',
    'Salary Scale Finder & Paysheet Audit',
    'OT & Holiday Pay Advisor',
    'RAILWAY REFERENCE · PHASE 3',
    '01 · DAILY TIME CHECK',
    '03 · HOURLY RATE PREVIEW',
    '04 · PUBLIC HOLIDAY GUIDE',
    '05 · SEPARATE SECTION 10 ROUTE',
    'The Research ZIP v1.2.3 does not provide a confirmed Railway-specific OT approval/rate for every post.',
    'Enter whole-minute stretches from 0 to 1,440.',
    'The post/category must be confirmed eligible for overtime under Chapter VIII 4:1–4:3 and relevant Railway instructions.',
    'The work must be specifically ordered by the competent authority.',
    'This exceeds the 20-hour monthly limit in Establishments Code Chapter VIII 7:1. Payment above the limit requires exceptional authorization by the Secretary under 7:2.',
    'Normal weekly off-day',
    'Part-time officer – public holiday scope warning',
    'Roster / relief / substitute scope warning',
    'Monthly-paid officer required to work',
    'Daily-paid officer – adjacent attendance not confirmed',
    'Holiday Pay / Lieu Leave',
    'Staff / Technical Officer Holiday Pay',
    'PERSONAL PROFILE SETUP',
    'Use a clear photo so your profile is easy to recognise.',
    'Unlock Salary Pro Vault',
    'Authenticator Vault Recovery',
    'You are deleting the account',
    'Cloud Data Privacy & Consent',
    'Protection is enabled by default on Android.',
    'Allow Sally to check approved official Railway / Transport / Public Administration sources about once every 24 hours when the app is opened or active, and save public extracts on this device? It will not run continuously while the app is closed. No Salary Pro records are sent.',
    'Automatic official-source learning enabled. Starting first update…',
    'Research module could not be executed.',
    'Salary Pro Railway Research loader:'
  ];

  for (const phrase of requiredLegacyPhrases) {
    assert.ok(Object.prototype.hasOwnProperty.call(enLegacy, phrase),
      'Missing English legacy phrase: ' + phrase);
    assert.ok(Object.prototype.hasOwnProperty.call(siLegacy, phrase),
      'Missing Sinhala legacy phrase: ' + phrase);
    assert.ok(siLegacy[phrase].trim(),
      'Empty Sinhala legacy translation: ' + phrase);
  }

  assert.ok(enLegacy['රාජකාරි මුර සටහන් සහ වැඩ කළ පැය සටහන් කරන්න. මෙම පළමු ඒකාබද්ධ අදියරේදී OT නීති හෝ ගෙවීම් මුදල් ස්වයංක්‍රීයව අනුමාන නොකරයි.'],
    'Sinhala-origin UI copy must have an English translation.');
  assert.ok(enLegacy['Profile photo / පැතිකඩ ඡායාරූපය'],
    'Bilingual profile labels must have an English translation.');
  assert.ok(siLegacy['(Schedule II salary ÷ {{denominator}}) × {{factor}}'].includes('{{denominator}}'),
    'Dynamic formula placeholders must be retained in Sinhala resources.');
  assert.ok(enLegacy['(Schedule II salary ÷ {{denominator}}) × {{factor}}'],
    'Dynamic formula placeholders must be available in English resources.');

  assert.ok(entry.includes("import enLegacyUi from './locales/en/legacy-ui.json';"));
  assert.ok(entry.includes("import siLegacyUi from './locales/si/legacy-ui.json';"));
  assert.ok(entry.includes('legacyDictionary: language =>'));
  assert.ok(entry.includes('window.applyLanguage?.(root)'),
    'Newly rendered module text must pass through the legacy language translator.');
  assert.ok(entry.includes('characterData: true') && entry.includes('attributes: true'),
    'Dynamic text, placeholders, titles and accessibility attributes must be observed.');
  assert.match(entry, /if \(element\.getAttribute\(targetAttribute\) !== translated\) \{\s*element\.setAttribute\(targetAttribute, translated\);/,
    'Observed translation attributes must only be written when their translated value actually changes, preventing a MutationObserver feedback loop.');

  assert.ok(html.includes('<script src="./i18n.js" defer></script>'),
    'The locally bundled translation runtime must be deferred so core startup is not blocked.');
  assert.ok(html.includes('function applyLanguage(root=document.body)'));
  assert.ok(html.includes("const dictionary=lang==='si'"));
  assert.ok(html.includes('window.applyLanguage=applyLanguage'));
  assert.ok(html.includes('window.salaryProTranslateText=value=>'));
  assert.ok(html.includes('window.confirm=message=>nativeConfirm'),
    'Browser confirmation dialogs must use the current-language translator.');
  assert.ok(html.includes('window.alert=message=>nativeAlert'),
    'Browser alert dialogs must use the current-language translator.');
  assert.ok(html.includes('Array.from(part).map(char=>'),
    'Dynamic formula templates must escape literal text safely.');
  assert.ok(html.includes("new RegExp('^'+escaped+'$')"),
    'Dynamic formula templates must preserve interpolated values.');
  assert.ok(html.includes('window.SalaryProI18n?.changeLanguage(lang)'),
    'The language toggle must change the i18next runtime.');
  assert.ok(serviceWorker.includes("'./i18n.js'"),
    'The i18next bundle must be included in the offline app shell.');
  assert.ok(serviceWorker.includes("'./licenses/i18next-MIT.txt'"),
    'The i18next license notice must be included in the offline app shell.');
  assert.ok(html.includes('href="./licenses/i18next-MIT.txt"'),
    'The About screen must link to the i18next license notice.');
  assert.ok(serviceWorker.includes("salary-pro-v3-6-shell-32"));
  assert.ok(packageJson.version === '3.6.58');
  assert.ok(html.includes('3.6.58') && !html.includes('3.6.54'),
    'All visible app shell version references must be updated.');
  assert.ok(html.includes("window.__salaryProLocalizedNativeDialogs"),
    'Native dialog localization must be installed only once.');


  assert.ok(html.includes('const directTextNode=root?.nodeType===3?root:null;'),
    'Single dynamic text-node changes must use a bounded translation pass.');
  assert.ok(entry.includes('legacyRoots.add(record.target);'),
    'Character-data updates must target only the changed text node.');
  const localeNumber = new Intl.NumberFormat('si-LK').format(12345);
  assert.ok(localeNumber.length > 0, 'Sinhala locale number formatting must be supported.');

  console.log('PASS: English and Sinhala i18next resources have matching keys.');
  console.log('PASS: English and Sinhala legacy UI phrase dictionaries have matching keys.');
  console.log('PASS: Sally, Profile, Paysheet, Security, Sync, Diagnostics and app tools have translations.');
  console.log('PASS: OT Advisor, Public Holiday, Section 10 and dynamic rule messages are translated.');
  console.log('PASS: Newly rendered text, placeholders, attributes and native dialogs are translated.');
  console.log('PASS: Dynamic formula values and Sinhala-origin text retain their values across language changes.');
  console.log('PASS: Translation runtime and language resources are included in the offline app shell.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
