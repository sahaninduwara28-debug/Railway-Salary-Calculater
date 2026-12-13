# NIC Profile Autofill QA — Salary Pro Ultimate V3.6.30

Source baseline: GitHub Actions Build #628 (V3.6.29), commit `2797e0eda64c54e486da463836baf4736ce62534`.

QA branch: `release-test/v3.6.30-nic-profile-autofill-build-628`.

## Scope
- Add offline NIC decoding to the Complete your profile gate and My Profile editor.
- Populate Date of Birth and Gender from old 9-digit + V/Q/X NIC values and new 12-digit NIC values.
- Keep the decoder local. No DRP service, HTTP request, or external identity database is used.
- Store DOB/Gender in the existing profile record and retain them through validated backup restore.
- Preserve existing required fields and profile completion rules. DOB/Gender are optional as a pair for existing users; if either is entered, both must be valid.

## Manual QA checklist
1. Confirm the build installs and opens, then check the existing dashboard, attendance, salary, overtime, leave, calendar, backup, lock and notification flows.
2. In Complete your profile, enter a valid 12-digit NIC and confirm DOB/Gender autofill.
3. Repeat in My Profile editor.
4. Test old NIC suffixes V, Q and X; confirm the 19YY birth-year warning appears and manually verify/edit the year.
5. Confirm invalid day numbers, whitespace, and impossible Gregorian dates are rejected.
6. Save the profile, restart the app, and confirm DOB/Gender remain.
7. Export and restore a backup, and confirm the DOB/Gender values remain.
8. Check that profiles without DOB/Gender still open and work as before.

## Interpretation note
Old NIC format does not contain an unambiguous century. The decoder provisionally maps YY to 19YY and explicitly asks the user to confirm or correct the year. The decoder does not claim to authenticate the NIC or validate a check digit.
