# NIC Profile Autofill QA — Salary Pro Ultimate V3.6.30

Baseline: Android Build #628, V3.6.29, commit `2797e0eda64c54e486da463836baf4736ce62534`.

Feature branch: `feature/nic-profile-autofill-build-628`.

## Scope
- Offline NIC decoding in both Complete your profile and My Profile.
- Auto-fill date of birth and gender from old 9-digit + V/Q/X NICs and new 12-digit NICs.
- No DRP lookup, remote API, external identity database or network request is used by the NIC decoder.
- Store DOB/Gender with the existing profile object and preserve them during validated backup restore.
- Existing profiles that have neither DOB nor Gender remain valid. If either is entered, both must be present and valid.

## Device QA checklist
1. Install the Release-Test APK and confirm the app starts.
2. Smoke-test dashboard, attendance, salary, OT, leave, calendar, Sally, backup/restore, app lock and notification behavior.
3. In Complete your profile, enter a valid 12-digit NIC and confirm DOB/Gender autofill.
4. Repeat in My Profile editor.
5. Test old NIC V, Q and X suffixes; verify the provisional 19YY warning and manually confirm/correct the year.
6. Confirm whitespace, invalid day codes, impossible Gregorian dates and future dates are rejected.
7. Save, restart, and confirm profile DOB/Gender remain.
8. Export and restore a backup; confirm values persist.
9. Confirm existing profiles with no DOB/Gender continue to work.

## Old NIC year caveat
Old NIC encodes only a two-digit year. The decoder provisionally maps YY to 19YY and requires the user to confirm or edit the year. It does not claim to authenticate an NIC or verify a check digit.
