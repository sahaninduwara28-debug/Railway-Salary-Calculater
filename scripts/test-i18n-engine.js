'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const i18next = require('i18next');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
const i18nEntry = fs.readFileSync(path.join(root, 'src/i18n/browser-entry.js'), 'utf8');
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

  const dashboardStaticKeys = [
    'dashboard.kicker','dashboard.title','dashboard.description','dashboard.salaryMonth','dashboard.importCalendar',
    'dashboard.netSalary','dashboard.takeHomeHint','dashboard.overtime','dashboard.otRecorded','dashboard.incentive',
    'dashboard.attendanceBased','dashboard.leaveCount','dashboard.weightedLeave','dashboard.quickActions',
    'dashboard.addEntry','dashboard.attendanceOrOt','dashboard.calendar','dashboard.viewThisMonth','dashboard.paysheet',
    'dashboard.scanCompare','dashboard.cloudSync','dashboard.backupStatus','dashboard.personalSnapshot',
    'dashboard.smartInsights','dashboard.savedRecordsOverview','dashboard.live','dashboard.savedDataRecovery',
    'dashboard.downloadRecovery','dashboard.timeOff','dashboard.annualPaidLeave','dashboard.loadingLeave',
    'dashboard.halfDayPolicy','dashboard.payComponents','dashboard.salaryBreakdown','dashboard.monthlyPerformance',
    'dashboard.salaryTrend','dashboard.paymentFollowUp','dashboard.otPayoutTracking','dashboard.markPaidHint',
    'dashboard.otEarnedMonth','dashboard.hours','dashboard.amount','dashboard.expectedPayout','dashboard.status',
    'dashboard.recentActivity','dashboard.thisMonthEntries'
  ];
  const attendanceStaticKeys = [
    'attendance.title','attendance.weekdays.sun','attendance.weekdays.mon','attendance.weekdays.tue',
    'attendance.weekdays.wed','attendance.weekdays.thu','attendance.weekdays.fri','attendance.weekdays.sat',
    'attendance.legend.casual','attendance.legend.medical','attendance.legend.half','attendance.legend.ot',
    'attendance.legend.bata','attendance.legend.duty','attendance.legend.short','attendance.notes','attendance.entriesTitle',
    'attendance.entriesDescription','attendance.addEntry','attendance.date','attendance.type','attendance.hours',
    'attendance.note','attendance.actions','attendance.dialog.add','attendance.dialog.date','attendance.dialog.type',
    'attendance.types.medical','attendance.types.casual','attendance.types.half','attendance.types.short',
    'attendance.types.duty','attendance.types.overtime','attendance.types.bata','attendance.dialog.hours',
    'attendance.dialog.otCategory','attendance.otRate125','attendance.otRate150','attendance.legacyOtRate',
    'attendance.dialog.note','attendance.dialog.optional','attendance.dialog.save'
  ];
  for (const key of [...dashboardStaticKeys, ...attendanceStaticKeys]) {
    assert.ok(instance.exists(key, { lng: 'en' }), 'Missing English screen key: ' + key);
    assert.ok(instance.exists(key, { lng: 'si' }), 'Missing Sinhala screen key: ' + key);
    assert.ok(html.includes('data-i18n="' + key + '"') || html.includes('data-i18n-placeholder="' + key + '"') || html.includes('data-i18n-aria-label="' + key + '"'),
      'Screen markup is not bound to translation key: ' + key);
  }
  for (const key of [
    'dashboard.hoursLogged','dashboard.noRecordsMonth','dashboard.noRecords','dashboard.edit','dashboard.delete',
    'dashboard.basicSalary','dashboard.cola','dashboard.grossPay','dashboard.epfEmployee','dashboard.epfEmployer',
    'dashboard.etfEmployer','dashboard.advance','dashboard.unpaidLeaveDeduction','dashboard.net','dashboard.bata',
    'dashboard.casualLeave','dashboard.medicalLeave','dashboard.daysLeft','dashboard.usedPaidQuota',
    'dashboard.todayRecords','dashboard.saved','dashboard.noEntrySaved','dashboard.attendanceOtToday',
    'dashboard.addDutyEntry','dashboard.overtimeThisMonth','dashboard.hoursValue','dashboard.estimatedOtPay',
    'dashboard.noOtRecorded','dashboard.casualRemaining','dashboard.medicalRemaining','dashboard.estimatedNetSalary',
    'dashboard.estimateSettings','dashboard.nextPayday','dashboard.today','dashboard.daysCount','dashboard.expectedDate',
    'dashboard.pendingOtForecast','dashboard.nextExpectedPayout','dashboard.noPendingOt','dashboard.suggestedNextStep',
    'dashboard.reviewOtPayout','dashboard.checkAttendance','dashboard.openOtTracking','dashboard.ensureEntries',
    'dashboard.paid','dashboard.pending','dashboard.undoPaid','dashboard.markPaid','dashboard.noSalaryData',
    'attendance.calendarAddEntry','attendance.validation.validDate','attendance.validation.validType',
    'attendance.validation.otHours','attendance.validation.otCategory','attendance.validation.noteLength',
    'attendance.validation.deleteConfirm'
  ]) {
    assert.ok(instance.exists(key, { lng: 'en' }), 'Missing English dynamic key: ' + key);
    assert.ok(instance.exists(key, { lng: 'si' }), 'Missing Sinhala dynamic key: ' + key);
  }
  assert.ok(html.includes("render();});"), 'Changing language must re-render dynamic dashboard and attendance content.');
  assert.ok(html.includes("function labelType(t){const keys="), 'Attendance entry types must use localized labels.');
  assert.ok(html.includes("function renderAnnualLeaveSummary(") && html.includes("dashboard.usedPaidQuota"),
    'Annual leave balance cards must use localized dynamic labels.');
  assert.ok(html.includes("function renderSmartInsights()") && html.includes("dashboard.todayRecords"),
    'Smart Insights cards must use localized dynamic labels.');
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

  assert.ok(i18nEntry.includes('if (element.textContent !== translated) element.textContent = translated;'),
    'Translation application must be idempotent to prevent MutationObserver loops.');
  assert.ok(i18nEntry.includes('const parent = node.parentElement;') && i18nEntry.includes('legacyRoots.add(keyedParent);'),
    'Dynamic text-node updates inside keyed elements must be translated.');

  assert.ok(html.includes('<script src="./i18n.js"></script>'),
    'The locally bundled translation runtime must be loaded by the app.');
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
  assert.ok(html.includes("node.parentElement?.closest?.('[data-i18n-dynamic=\"true\", [data-i18n]]')"),
    'The legacy English text restoration must leave dynamic update values untouched.');
  assert.ok(html.includes("parent.closest('[data-i18n-dynamic=\"true\", [data-i18n]]')"),
    'The legacy Sinhala text walker must leave dynamic update values untouched.');


  const enLegacy = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/locales/en/legacy-ui.json'), 'utf8'));
  const siLegacy = JSON.parse(fs.readFileSync(path.join(root, 'src/i18n/locales/si/legacy-ui.json'), 'utf8'));
  assert.deepEqual(Object.keys(siLegacy).sort(), Object.keys(enLegacy).sort(), 'Legacy locale keys must match.');
  assert.ok(Object.keys(enLegacy).length >= 200, 'The legacy dictionary must cover the major Salary Pro screens.');
  assert.equal(siLegacy['Chat with Sally'], 'සැලි සමඟ කතා කරන්න');
  assert.equal(siLegacy['Cloud Data Privacy & Consent'], 'Cloud දත්ත පෞද්ගලිකත්වය සහ එකඟතාව');
  assert.equal(siLegacy['Duty Roster & Smart OT'], 'රාජකාරි ලේඛනය සහ Smart OT');
  assert.equal(siLegacy['Salary Scale Finder & Paysheet Audit'], 'වැටුප් පරිමාණ සෙවුම සහ වැටුප් පත්‍රිකා විගණනය');
  assert.ok(i18nEntry.includes('window.applyLanguage?.(root)'), 'Dynamic modules must invoke the legacy translator.');
  assert.ok(i18nEntry.includes('legacyDictionary: language =>'), 'Legacy phrase resources must be accessible.');
  assert.ok(html.includes('function applyLanguage(root=document.body)'), 'Legacy translator must support subtree updates.');
  assert.ok(html.includes('window.applyLanguage=applyLanguage'), 'The runtime must expose the translator for dynamically added UI.');


  const criticalUiPhrases = ["RAILWAY REFERENCE · PHASE 3","The Research ZIP v1.2.3 does not provide a confirmed Railway-specific OT approval/rate for every post.","01 · DAILY TIME CHECK","Countable overtime stretches","03 · HOURLY RATE PREVIEW","Approved OT hourly charge","04 · PUBLIC HOLIDAY GUIDE","Holiday Pay / Lieu Leave","05 · SEPARATE SECTION 10 ROUTE","Staff / Technical Officer Holiday Pay","You are deleting the account","Unlock Salary Pro Vault","Authenticator Vault Recovery","Protection is enabled by default on Android.","Cloud Data Privacy & Consent","Duty Roster & Smart OT"];
  for (const phrase of criticalUiPhrases) {
    assert.ok(Object.prototype.hasOwnProperty.call(enLegacy, phrase), 'Missing English legacy phrase: ' + phrase);
    assert.ok(Object.prototype.hasOwnProperty.call(siLegacy, phrase), 'Missing Sinhala legacy phrase: ' + phrase);
    assert.ok(typeof siLegacy[phrase] === 'string' && siLegacy[phrase].trim().length > 0, 'Empty Sinhala legacy translation: ' + phrase);
  }

  const additionalPhrases = ["PERSONAL PROFILE SETUP","Use a clear photo so your profile is easy to recognise.","🔒 NIC, DOB and Gender are processed on this device. No DRP lookup is used.","Verify your account to recover the encrypted vault key.","Send one-time code","Verify code & recover vault","Overtime time checks, approved-rate references and Public Holiday guidance.","Chapter VIII 5:2–5:3: full normal duty, late/leave set-off, 30-minute continuous minimum, one-hour daily aggregate minimum and 15-minute fractions. These are general-code checks, not confirmation of Railway post eligibility or claim approval.","The Research ZIP v1.2.3 does not provide a confirmed Railway-specific OT approval/rate for every post.","Holiday Pay / Lieu Leave","Staff / Technical Officer Holiday Pay","When enabled, Android FLAG_SECURE blocks screenshots, screen recording and Recent Apps previews. Turn it off only when you need to capture the app screen, then turn it on again. It cannot block an external camera photograph."];
  for (const phrase of additionalPhrases) {
    assert.ok(Object.prototype.hasOwnProperty.call(enLegacy, phrase), 'Missing English app phrase: ' + phrase);
    assert.ok(Object.prototype.hasOwnProperty.call(siLegacy, phrase), 'Missing Sinhala app phrase: ' + phrase);
    assert.ok(siLegacy[phrase].trim(), 'Empty Sinhala app translation: ' + phrase);
  }

  const engineAndModulePhrases = ["2/3 of the previously approved amount","3/4 of the previously approved amount","4/5 of the previously approved amount","5/6 of the previously approved amount","full amount","Enter whole-minute stretches from 0 to 1,440.","Late attendance / leave time must be zero or more minutes.","Enter actual and prescribed weekly hours as zero or more minutes.","For a fixed weekly roster/shift, Chapter VIII clause 5:6 compares actual hours with the prescribed weekly hours. This is a time comparison, not an automatic payment approval.","Confirm the exact previously approved 1/x charge for this post from a written authority or pay record.","Enter the applicable Schedule II salary basis.","Select the exact denominator that was already approved for this post.","PA Circular 10/2025, paragraph 5.1","Conditional / deferred under paragraph 5.3","This conversion applies only where the relevant 1/x hourly charge was already approved for the officer/post. Paragraph 5.3 states that the total value under 5.1 and 5.2 will be paid once the public financial situation turns preferable.","Consolidated monthly salary ÷ 240","PA Circular 10/2025, paragraph 5.4; Establishments Code Chapter VIII 6:1","Reference estimate; applicable approval still required","Only for officers within paragraph 5.4. If a different properly approved institutional method exists, paragraph 5.4 requires DG Establishments approval of revised rates; until then, the circular refers to the last salary received under PA Circular 03/2016 and subsequent circulars. COLA is excluded.","Last approved hourly amount entered from the existing pay record","PA Circular 10/2025, paragraph 5.4 transitional provision","Manual reference only","The app cannot verify the historical approval or last salary. Do not infer this amount from a current scale; check the existing approval and applicable PA Circular 03/2016 amendments.","Choose a rate method only after confirming the applicable written authority.","Countable OT hours and previous monthly OT hours must be zero or more.","You have marked the Secretary’s exceptional authorization as obtained. Retain that written approval; the app has not verified it.","This exceeds the 20-hour monthly limit in Establishments Code Chapter VIII 7:1. Payment above the limit requires exceptional authorization by the Secretary under 7:2.","Within the 20-hour monthly reference limit. Prior orders, budget controls and post eligibility still apply.","The post/category must be confirmed eligible for overtime under Chapter VIII 4:1–4:3 and relevant Railway instructions.","The work must be specifically ordered by the competent authority.","The work must be outside normal working hours.","The work must be urgent, special and not reasonably performable within normal hours; routine/accumulated work is excluded.","Enter the confirmed consolidated monthly salary (Schedule II salary basis) excluding COLA.","Enter the approved consolidated monthly salary to estimate 1/30 day’s pay.","Conditional / deferred under PA Circular 10/2025 paragraph 5.3","Normal weekly off-day","Part-time officer – public holiday scope warning","Roster / relief / substitute scope warning","Saturday / weekend work","Sunday – check normal weekly off-day","Monthly-paid officer required to work","Daily-paid officer – adjacent attendance not confirmed","Adjacent attendance condition not met","Daily-paid officer – lieu leave option","Monthly-paid Staff / Field / OT-ineligible officer","Chapter VIII 9:2 permits an eligible monthly-paid officer to choose leave in lieu or additional day’s pay at 1/30 of monthly salary. Confirm the classification and conditions before selecting.","Automatic update complete ·","Railway Research data part","Holiday pack unavailable:"];
  for (const phrase of engineAndModulePhrases) {
    assert.ok(Object.prototype.hasOwnProperty.call(enLegacy, phrase), 'Missing English engine/module phrase: ' + phrase);
    assert.ok(Object.prototype.hasOwnProperty.call(siLegacy, phrase), 'Missing Sinhala engine/module phrase: ' + phrase);
    assert.ok(siLegacy[phrase].trim(), 'Empty Sinhala engine/module translation: ' + phrase);
  }

  for (const [source, expectedEnglish] of Object.entries({"Sally · සැලි":"Sally","Your salary & attendance companion · ඔබේ වැටුප් සහ පැමිණීමේ සහායකයා":"Your salary & attendance companion","Ready · ඔබේ ප්‍රශ්නය අහන්න.":"Ready · Ask your question.","Enable Gemini Cloud AI · Gemini Cloud AI සක්‍රිය කරන්න":"Enable Gemini Cloud AI","Allow official-source research · නිල මූලාශ්‍ර පර්යේෂණයට අවසර දෙන්න":"Allow official-source research","Automatic Knowledge Updates · Sallyගේ ස්වයංක්‍රීය දැනුම් යාවත්කාලීන":"Automatic Knowledge Updates","Date of birth / උපන් දිනය":"Date of birth","Gender / ස්ත්‍රී පුරුෂභාවය":"Gender","Select / තෝරන්න":"Select","Male / පුරුෂ":"Male","Female / ස්ත්‍රී":"Female","Search / සොයන්න":"Search","Office / Depot / Workshop තෝරන්න":"Select Office / Depot / Workshop","Office / Depot / Workshop name (optional) / නම (අමතරව)":"Office / Depot / Workshop name (optional)","Other grade / වෙනත් ශ්‍රේණියක්":"Other grade","Enter exact grade / ශ්‍රේණිය ලියන්න":"Enter exact grade","Sub Department / Unit තෝරන්න":"Select Sub Department / Unit","Designation තෝරන්න":"Select Designation","Service Category තෝරන්න":"Select Service Category","Grade තෝරන්න":"Select Grade","Enter exact job title / පත්වීම් ලිපියේ ඇති තනතුර":"Enter exact job title shown in the appointment letter","Enter service category / සේවා කාණ්ඩය ලියන්න":"Enter service category","Other / වෙනත්":"Other","· candidate / තහවුරු කර නැත":"· candidate / not verified","Full normal duty turn completed for this day / සම්පූර්ණ සාමාන්‍ය රාජකාරි වාරය ඉටු කළා.":"Full normal duty turn completed for this day","මෙම තොරතුරු Save කළ විට මෙම device එකේ තහවුරු කර සුරකියි. වෙනත් device එකකින් ලබාගැනීමට Cloud Sync consent ලබාදී backup සක්‍රිය කරන්න.":"These details are verified and saved on this device when you select Save. To access them on another device, provide Cloud Sync consent and enable backup.","රාජකාරි මුර සටහන් සහ වැඩ කළ පැය සටහන් කරන්න. මෙම පළමු ඒකාබද්ධ අදියරේදී OT නීති හෝ ගෙවීම් මුදල් ස්වයංක්‍රීයව අනුමාන නොකරයි.":"Record duty shifts and hours worked. In this first integrated phase, OT rules and payment amounts are not inferred automatically.","දත්ත Salary Pro app profile එක සමඟ සුරැකේ. Master Password සක්‍රිය නම් encrypted vault එකට ඇතුළත් වේ. Attendance / Leave / OT ගණනය කිරීම්වලට වෙනමයි.":"Data is saved with the Salary Pro app profile. If Master Password is enabled, it is included in the encrypted vault. It remains separate from Attendance / Leave / OT calculations.","Profile photo / පැතිකඩ ඡායාරූපය":"Profile photo","Full name / සම්පූර්ණ නම":"Full name","NIC number / ජාතික හැඳුනුම්පත් අංකය":"NIC number","Phone number / දුරකථන අංකය":"Phone number","Employee ID / සේවක අංකය":"Employee ID","Email / ඊමේල් (Google account)":"Email (Google account)","Sallyගේ සුරැකි නිල මූලාශ්‍ර භාවිත කළා. මේ සටහන් පැරණි විය හැකියි; අලුත් සංශෝධන තිබේදැයි මුල් නිල සබැඳිවලින් තහවුරු කරන්න.":"Using Sally's saved official sources. These notes may be out of date; check the original official links for later amendments.","Sallyගේ සුරැකි නිල මූලාශ්‍රවලින් අදාළ තොරතුරු සොයාගත්තා. අවශ්‍ය නම් සම්පූර්ණ නිල ලේඛනය විවෘත කර බලන්න.":"Relevant information was found in Sally's saved official sources. Open the full official document if needed.","මෙය පුද්ගලික වැටුප්/සේවා තොරතුරු හෝ හඳුනාගැනීමේ අංක ඇතුළත් විය හැකි නිසා Online Research වෙත යවන්නේ නැහැ. පුද්ගලික වාර්තා Offline Sally තුළම බලන්න.":"This may contain personal payroll/service details or identifiers, so it will not be sent for online research. Check personal records using Offline Sally.","Railway Rules Research අක්‍රියයි. Sally tools තුළ Internet Research අවසරය සක්‍රිය කර නැවත අහන්න.":"Railway Rules Research is off. Enable Internet Research consent in Sally tools, then ask again.","ක් ලබාගත්තා. Gemini Cloud AI වෙනම සක්‍රිය නැති නිසා මම නීති අනුමාන කරලා පිළිතුරක් දෙන්නේ නැහැ. පහත නිල ලේඛන බලන්න.":"Information was retrieved. Gemini Cloud AI is not enabled separately, so I will not guess the rules. Review the official documents below.","මෙම උපාංගයේ සුරැකි Sally දැනුම් සටහන් මකා දැමූ අතර ස්වයංක්‍රීය යාවත්කාලීන ද අක්‍රිය කළා.":"Saved Sally knowledge notes were cleared on this device and automatic updates were turned off."})) {
    assert.equal(enLegacy[source], expectedEnglish, 'Sinhala-origin content must have an English translation: ' + source);
  }
  assert.ok(html.includes("const dictionary=lang==='si'"), 'Both locale directions must resolve a translation dictionary.');
  assert.ok(html.includes("state={original:node.nodeValue,rendered:node.nodeValue}"), 'Dynamic DOM text changes must refresh the original text before translation.');


  const finalModulePhrases = ["not yet","official source(s)","Jina Reader","returned HTTP","returned no readable text","could not be retrieved","No approved official source is configured for this question yet.","saved knowledge note(s) · local device only","saved paysheet month(s) available on this device.","designation(s) found","· showing first 100","Audit could not run:","No exact Research Database match for the saved Profile designation.","Loaded saved Profile designation:","Loading offline Railway salary reference…","Offline Research Database v","loaded successfully. Read-only reference mode.","Could not load offline salary reference:","marked dates","· Pack","(subject to variation)","Holiday pack unavailable:","Unsupported holiday pack.","Public Holiday Calendar:","The offline holiday pack could not be loaded. Check for an app update.","Automatic update complete ·","official source(s) saved ·","Partial automatic update ·","source(s) saved ·","unavailable. A retry will be allowed after the backoff period.","source(s) retrieved ·","clear knowledge","Internet research is off. Enable official-source research first.","Sri Lanka Railway salary overtime leave rules","Official information was retrieved but could not be saved on this device."];
  for (const phrase of finalModulePhrases) {
    assert.ok(Object.hasOwn(enLegacy, phrase), 'Missing English module phrase: ' + phrase);
    assert.ok(Object.hasOwn(siLegacy, phrase), 'Missing Sinhala module phrase: ' + phrase);
  }

  assert.ok(html.includes("for(const [pattern,translated] of Object.entries(dictionary))"), 'Translation supports dynamic placeholders.');
  assert.ok(enLegacy['(Schedule II salary ÷ {{denominator}}) × {{factor}}']);
  assert.ok(siLegacy['(Schedule II salary ÷ {{denominator}}) × {{factor}}'].includes('{{denominator}}'));

  assert.ok(html.includes("Array.from(part).map(char=>"), 'Template translation escapes literal text safely.');
  assert.ok(html.includes("new RegExp('^'+escaped+'
  assert.ok(locale.length > 0, 'The runtime must support locale-aware number formatting.');

  console.log('PASS: English and Sinhala resources have matching translation keys.');
  console.log('PASS: i18next switches both languages and resolves Settings translations.');
  console.log('PASS: navigation and Settings screens are connected to stable translation keys.');
  console.log('PASS: locally bundled translation runtime is included in the offline shell.');
  console.log('PASS: legacy phrase dictionaries cover the major app screens in both languages.');
  console.log('PASS: dynamically rendered module content is retranslated.');
  console.log('PASS: Sinhala locale formatting is available through Intl.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
)"), 'Template translation matches dynamic value placeholders.');

  assert.ok(html.includes('window.salaryProTranslateText=value=>'), 'Native dialog text uses the current locale translator.');
  assert.ok(html.includes('window.confirm=message=>nativeConfirm'), 'Browser confirmations are translated before display.');
  assert.ok(html.includes('window.alert=message=>nativeAlert'), 'Browser alerts are translated before display.');
  assert.equal(siLegacy['Allow Sally to check approved official Railway / Transport / Public Administration sources about once every 24 hours when the app is opened or active, and save public extracts on this device? It will not run continuously while the app is closed. No Salary Pro records are sent.'].includes('Sallyට අවසර'), true);

  assert.equal(siLegacy['Research module could not be executed.'], 'Research module ක්‍රියාත්මක කළ නොහැකි විය.');
  assert.equal(siLegacy['Salary Pro Railway Research loader:'], 'Salary Pro Railway Research දත්ත පූරකය:');
  const locale = new Intl.NumberFormat('si-LK').format(12345);
  assert.ok(locale.length > 0, 'The runtime must support locale-aware number formatting.');

  console.log('PASS: English and Sinhala resources have matching translation keys.');
  console.log('PASS: i18next switches both languages and resolves Settings translations.');
  console.log('PASS: navigation and Settings screens are connected to stable translation keys.');
  console.log('PASS: locally bundled translation runtime is included in the offline shell.');
  console.log('PASS: legacy phrase dictionaries cover the major app screens in both languages.');
  console.log('PASS: dynamically rendered module content is retranslated.');
  console.log('PASS: Sinhala locale formatting is available through Intl.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
