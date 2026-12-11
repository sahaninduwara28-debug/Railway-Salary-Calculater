# Salary Pro Ultimate — Project Status & Remaining Work (සිංහල)

**Audit date:** 2026-12-11  
**Current app source:** `release/v3.6.0`  
**Current validated release APK:** GitHub Actions Build #407

## නිවැරදි source / build තේරීම

- `release/v3.6.0` හි `package.json` version එක 3.6.0 වන අතර Android Build #407 එම branch commit එකෙන් සාර්ථකව APK එක නිපදවා ඇත.
- Build #407 artifact: `Salary-Pro-Android-Release-V3.6.0`.
- Dec 11 දින අලුත්ම Actions run වූ Build #421 එක `rebuild/salary-pro-build-197` branch එකෙන් ගොස් package version 3.5.0 භාවිතා කරයි. එය Admin PWA / Worker වෙනස්කම් සහිත run එකක් බැවින් V3.6.0 app release එකට වඩා අලුත් source එකක් ලෙස නොසලකන්න.
- `feature/centralized-diagnostics-v1-243-baseline` යන Build #243 baseline branch එක වෙනම තබාගන්න. `release/v3.6.0` branch එක එම baseline එකට commits 128ක් ඉදිරියෙන් සහ behind commits 0ක් ලෙස පරීක්ෂා කර ඇත. Baseline branch එකට push/overwrite නොකරන්න.

## Build #407 — CI පරීක්ෂණ

සියලුම build steps සාර්ථකයි. පහත automated regressions pass වී ඇත:

- Salary calculations සහ configurable payroll settings.
- Firebase Google sign-in scope සහ public OAuth/legal pages.
- Google Calendar history import සහ native Android Calendar bridge.
- Backup validation, encrypted restore/durable save සහ offline-first startup.
- Cloud Sync / Sally usage rules සහ month-language / internet safety tests.
- Developer Diagnostics privacy/storage checks.
- Biometric App Lock, Auto Lock, device rotation සහ screen-capture protection.
- Account deletion, Android `FLAG_SECURE`, app update flow සහ V3.6.0 UI/navigation.
- Release APK build, signing fingerprint verification සහ artifact upload.

**මෙය CI pass බව පමණි; සැබෑ Android phone එකක සියලුම flows පරීක්ෂා කළ බවක් නොවේ.**

## Free-first තීරණය

V3.6.0 Android source එක දැනටමත් Google Play Services `AuthorizationClient` හරහා native Calendar authorization කරයි. එය `calendar.events.owned.readonly` scope එකෙන් short-lived access token එකක් ලබාගෙන Google Calendar API වෙත සෘජුව යවයි. Regression test එකෙන් native connection/import එක Firebase Functions වෙත call නොකරන බවත් server authorization code flow එක භාවිතා නොකරන බවත් තහවුරු කරයි.

එබැවින්:
- Build #407 APK එකේ Android Google Calendar භාවිතයට `GOOGLE_OAUTH_CLIENT_SECRET` / Functions token broker අවශ්‍ය නැහැ.
- `GOOGLE_SERVICES_JSON` යනු GitHub Actions repository secret එකක්; එය Google Secret Manager එකේ පැරණි matching secret එකක් නොවේ.
- Firebase Functions / SMTP / Twilio / remote OTP recovery වැනි server features optional ලෙස තබන්න. ඒවා සක්‍රිය කිරීමට පෙර billing සහ provider costs පරීක්ෂා කරන්න.
- පැරණි Vault private recovery key එකක් තිබේ නම් අලුත් RSA key pair එකක් generate කර replace නොකරන්න. Private key එක `www/vault-public-key.pem` public key එකට ගැළපිය යුතුය.

## ඉතිරි වැඩ — පිළිවෙළ

1. **Build #407 phone acceptance:** test APK install කර Google login, app profile, Calendar connect/import (current + historical), same-account validation පරීක්ෂා කරන්න.
2. **Security/device tests:** fingerprint/face unlock + PIN fallback, Auto Lock, portrait/landscape rotation, recent-app preview, screenshot/screen-recording default ON සහ Settings OFF/ON behaviour පරීක්ෂා කරන්න.
3. **Salary data tests:** salary settings, attendance, leave quotas, OT rates, OT payout delay, paysheet scan/save/history — test data එකෙන් පැරණි සහ නව මාස සසඳන්න.
4. **Offline + backup:** airplane mode තුළ startup/calculations; JSON export/restore; Vault Master Password enable කළා නම් encrypted export/restore වෙනම test copy එකකින් පරීක්ෂා කරන්න.
5. **Local reminders:** notification permission, test notification, schedule/cancel, app restart පසු reminder පරීක්ෂා කරන්න.
6. **Cloud services (optional):** privacy consent, Firestore rules, last successful sync, encrypted backup/restore පරීක්ෂා කරන්න. Remote Vault OTP/Email/SMS recovery සක්‍රිය කරන්න තීරණය කළොත් පමණක් Functions secrets සහ provider setup සිදු කරන්න.

## Secret Manager — පැරණි matching secret

Secret Manager හි පෙර version එකක් බලන්න: Google Cloud Console → Secret Manager → අදාල secret → Versions → අවශ්‍ය පැරණි version එක → Actions → View secret value. Value එක බැලීමට `roles/secretmanager.secretAccessor` permission අවශ්‍ය විය හැක.

`VAULT_RECOVERY_PRIVATE_KEY` නම් `www/vault-public-key.pem` එකට ගැළපෙන පැරණි private PEM version එක පමණක් භාවිතා කරන්න. `GOOGLE_OAUTH_CLIENT_SECRET` නම් එය V3.6.0 Android native Calendar route එකට අවශ්‍ය නැහැ. Secret value එක chat, issue, repository හෝ screenshot එකකට ඇතුළත් නොකරන්න.

## ආරක්ෂිත links

- [V3.6.0 release Build #407](https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/48550675655)
- [Build #421 (older V3.5.0 codebase branch run)](https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/actions/runs/48714078929)
- [Repository](https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater)
