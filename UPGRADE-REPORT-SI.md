# Salary Pro Ultimate V3.5 — Upgrade report

## එකතු කළ / සක්‍රිය කළ code features

- **Master Password Vault:** local IndexedDB තුළ AES-256-GCM encrypted data vault. Master Password එක PBKDF2-SHA256 (310,000 iterations) මඟින් derive කරන AES-256-GCM key එකකින් data key එක wrap කරයි.
- **Recovery envelope:** random 256-bit data key එක RSA-OAEP-SHA256 public key එකෙන් wrap කර encrypted backup එකට ඇතුළත් කරයි. Private key එක Firebase Functions Secret `VAULT_RECOVERY_PRIVATE_KEY` තුළ පමණක් තබන්න.
- **Recovery factors:** වෙනම Vault Authenticator TOTP, verified Email OTP, enrolled Firebase phone factor වෙත SMS OTP. Server-side expiry, cooldown, attempts, replay protection සහ UID binding ඇතුළත්ය.
- **OTP Recovery on/off:** Security Center switch එක server-side Firestore setting එකක් වෙනස් කරයි. OFF කළ විට Email/SMS/TOTP Vault recovery requests සහ verification backend එකෙන් අවහිර කරයි. Firebase sign-in MFA enrollment එක වෙනම පවතී.
- **Encrypted cloud backup:** encrypted envelope එක Firebase Firestore වෙත යවයි. Recovery token එක verified account එකේම cloud envelope එකට සීමා කර ඇත. Firestore rules server-only collections සඳහා direct client access අවහිර කරයි.
- **Admin recovery:** දැනට ඉල්ලූ developer/admin data-access flow එක server callable function එකක් සහ audit record එකක් හරහා පමණක් ක්‍රියා කරයි.
- **Native reminders:** Android/iOS Capacitor Local Notifications මඟින් attendance, salary, OT payout සහ weekly reminders schedule/cancel/test කරයි. Web/PWA preview එකේ සත්‍ය scheduled delivery නැත.
- **Google Calendar:** Android native Google server authorization-code flow එක Firebase Functions වෙත යවා refresh token එක server-side තබයි. Native iOS server-auth-code flow එක මේ project එකෙන් තවම සකසා නැත; iOS හි web fallback භාවිත කරන්න.
- **UI:** iOS-inspired Liquid Glass styling, compact consistent controls, 44px touch targets, Smart Insights dashboard panel සහ Sinhala labels.

## අනිවාර්ය cloud setup

1. Firebase Cloud Functions deploy කිරීමට Blaze billing plan අවශ්‍යයි. Budget alerts සකසන්න.
2. Firebase Authentication providers enable කර email verification අවශ්‍ය කරන්න. Sign-in TOTP/SMS MFA භාවිතා කිරීමට Authentication with Identity Platform upgrade කර TOTP/Phone MFA providers සක්‍රිය කරන්න.
3. `VAULT-AND-SECURITY-SETUP-SI.md` හි සඳහන් Functions secrets සියල්ල set කරන්න: `VAULT_RECOVERY_PRIVATE_KEY`, `OTP_PEPPER`, SMTP secrets, Twilio secrets සහ Google OAuth client id/secret.
4. Private PEM file එක GitHub repository හෝ ZIP එකට upload නොකරන්න. එහි සම්පූර්ණ content එක Firebase secret prompt එකට පමණක් paste කරන්න.
5. `firebase deploy --only firestore:rules,functions` ධාවනය කරන්න.
6. GitHub Actions secret `GOOGLE_SERVICES_JSON` සකසා Android APK workflow එක ධාවනය කරන්න.
7. Google Calendar භාවිතා කිරීමට Google Calendar API enable කර Web OAuth Client ID/Secret set කරන්න. Build log එකේ ලැබෙන APK SHA-1 අගය Firebase/Google Cloud Android OAuth client එකේ ලියාපදිංචි කරන්න.

## කළ පරීක්ෂණ

- JavaScript syntax: `www/index.html` inline script, `www/vault.js`, native bridge සහ `functions/index.js` — pass.
- JSON: package, Functions package, Capacitor, Firebase config, Google Services config, manifest — pass.
- Python scripts compile — pass.
- HTML IDs: duplicate IDs නැත; inline onclick handlers වල undefined function names හමු නොවීය.
- Vault crypto harness: RSA recovery wrapper, AES-GCM round trip, wrong-password rejection, encrypted update සහ Master Password rotation — pass.
- TOTP helper harness: RFC Base32/TOTP vectors, replay prevention, AES-GCM TOTP-secret encryption සහ UID binding — pass.
- Android Firebase/Manifest helper scripts දෙවරක් ධාවනය කර idempotency — pass.
- Public/private RSA key pair match — pass (private key ZIP එකට ඇතුළත් කර නැත).

## තවම මෙහිදී තහවුරු කළ නොහැකි දේ

- `npm install --package-lock-only` මෙහිදී timeout වූ නිසා dependencies install කර Android Gradle APK build එකක් සම්පූර්ණ කිරීමට නොහැකි විය. ඒ නිසා emulator/physical-device end-to-end testing කළ බව කියන්නේ නැත.
- Cloud Functions, SMTP/Twilio delivery, Google OAuth code exchange සහ Firebase Identity Platform MFA සත්‍ය project එකේ secrets/providers සකසා deploy කළ පසුව පමණක් end-to-end ක්‍රියා කරයි.
- iOS-inspired UI තිබුණද මේ ZIP එකේ GitHub workflow එක Android APK එක පමණක් build කරයි. App Store build එකක් නොවේ.

## Encryption transparency

Cloud recovery private key එක developer/project admin සතුව පවතින බැවින් developer/admin හට encrypted cloud backup decrypt කළ හැක. මෙය storage encryption සහ recovery ලබාදෙන නමුත් developer වෙතින් end-to-end encryption නොවේ. App එකේ Privacy/Terms notice එක මේ සීමාව පැහැදිලි කරයි.
