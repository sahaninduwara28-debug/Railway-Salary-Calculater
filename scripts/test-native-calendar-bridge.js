#!/usr/bin/env node
// Static integration guard for the production Android Google Calendar native bridge.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const nativeBridge = fs.readFileSync(path.join(root, 'src', 'native-auth.js'), 'utf8');
const patcher = fs.readFileSync(path.join(root, 'scripts', 'patch-android-calendar-auth.py'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'android-apk.yml'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

if (!nativeBridge.includes("registerPlugin('SalaryProCalendarAuth')")) {
  throw new Error('The WebView bridge does not register SalaryProCalendarAuth.');
}
if (!patcher.includes('@CapacitorPlugin(name = "SalaryProCalendarAuth")') ||
    !patcher.includes('registerPlugin(SalaryProCalendarAuthPlugin.class);') ||
    !patcher.includes('CalendarAuthorizationActivity') ||
    !patcher.includes('calendar.events.owned.readonly') ||
    patcher.includes('https://www.googleapis.com/auth/calendar.events.readonly') ||
    patcher.includes('https://www.googleapis.com/auth/calendar.readonly')) {
  throw new Error('The Android Calendar plugin or authorization activity registration is incomplete.');
}
const syncAt = workflow.indexOf('npx cap sync android');
const patchAt = workflow.indexOf('python3 scripts/patch-android-calendar-auth.py');
const buildAt = workflow.indexOf('./gradlew assembleDebug');
if (syncAt < 0 || patchAt < 0 || buildAt < 0 || !(syncAt < patchAt && patchAt < buildAt)) {
  throw new Error('The Android build must sync Capacitor, patch Calendar auth, then build the APK in that order.');
}
if (packageJson.dependencies?.['@capacitor-firebase/authentication'] !== '7.5.0' ||
    !packageJson.dependencies?.['@capacitor/android']) {
  throw new Error('Required Capacitor Firebase Authentication / Android dependencies are missing.');
}
process.stdout.write('PASS WebView registers SalaryProCalendarAuth\n');
process.stdout.write('PASS Android plugin and authorization activity are generated\n');
process.stdout.write('PASS Calendar native patch runs after cap sync and before APK build\n');
process.stdout.write('PASS required Capacitor dependencies are present\n');
