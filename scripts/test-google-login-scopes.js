'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'www', 'index.html'), 'utf8');

assert.match(
  html,
  /function googleProvider\(\)\{return new window\._authMod\.GoogleAuthProvider\(\)\}/,
  'Basic Google sign-in must use the identity-only provider.'
);
assert.match(
  html,
  /function googleCalendarProvider\(\)\{const p=new window\._authMod\.GoogleAuthProvider\(\);p\.addScope\(GOOGLE_CALENDAR_SCOPE\);return p\}/,
  'Calendar authorization must use a separate provider with the explicit Calendar scope.'
);
assert.match(
  html,
  /const GOOGLE_CALENDAR_SCOPE='https:\/\/www\.googleapis\.com\/auth\/calendar\.events\.owned\.readonly'/,
  'The narrowly scoped read-only Calendar permission must remain available for the optional Calendar connection.'
);

const loginStart = html.indexOf('async function loginGoogle(){');
const loginEnd = html.indexOf('const CAL_KW=', loginStart);
assert.ok(loginStart >= 0 && loginEnd > loginStart, 'Could not locate the loginGoogle function.');
const loginBlock = html.slice(loginStart, loginEnd);
assert.match(
  loginBlock,
  /signInWithPopup\(auth,googleProvider\(\)\)/,
  'Web sign-in must use the identity-only provider.'
);
assert.doesNotMatch(
  loginBlock,
  /googleCalendarProvider|calendar\.events\.readonly|credentialFromResult/,
  'Basic sign-in must not request Calendar data access or consume a Calendar access token.'
);

const calendarStart = html.indexOf('async function acquireCalendarAccessToken(){');
const calendarEnd = html.indexOf('async function connectGoogleCalendar(){', calendarStart);
assert.ok(calendarStart >= 0 && calendarEnd > calendarStart, 'Could not locate the Calendar authorization functions.');
const calendarBlock = html.slice(calendarStart, calendarEnd);
assert.match(
  calendarBlock,
  /signInWithPopup\(auth,googleCalendarProvider\(\)\)/,
  'Calendar access must request the separate Calendar-scoped provider only when needed.'
);

console.log('Google OAuth scope separation tests passed.');
