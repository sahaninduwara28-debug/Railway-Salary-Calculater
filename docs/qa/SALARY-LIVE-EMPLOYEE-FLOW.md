# Salary Live employee flow — month correctness and local-only usability

Base: Build #1245 / PR #46, commit 610d7b4afac704261d704741ccf3af17c9f4746f.
Scope: Employee Android app only. No Admin PWA, Admin Worker or Firebase deployment changes.

## Corrections
1. Manual salary confirmation no longer requires choosing a bank when separate community-sharing consent is off. Local-only status remains usable offline.
2. Bank notification cards show the salary month derived from the notification timestamp. Confirming a candidate selects and saves that month, not a different month selected elsewhere in the UI.
3. Invalid candidate records without an ID, supported bank code or valid timestamp are not offered for confirmation.
4. Repeated community reporting for the same employee/month is treated as already shared, not as a failed operation or a duplicate count.
5. If optional Cloud sharing fails, the UI explicitly says the personal confirmation was saved locally but community sharing failed.
6. Consent toggle feedback explains that opting out does not disable local tracking and does not remove aggregate counts already shared.

## Safety boundaries
- Raw bank notification text, account numbers, transaction amounts and OTP/password text remain discarded by the Android listener.
- A bank credit remains only a possible candidate; the employee must explicitly confirm it.
- Community reporting remains a separate, explicit opt-in.
- Treasury Government Servants dates remain reference-only; they do not guarantee Railway payroll processing or bank-credit timing.
- No salary, OT or leave calculation formula is changed.

## Regression coverage
The existing test:salary-live-tracker suite asserts the month-derived candidate flow, local-only confirmation without bank selection, idempotent community reporting and truthful local-save/Cloud-share status messaging. The Android APK workflow already runs this suite before packaging.
