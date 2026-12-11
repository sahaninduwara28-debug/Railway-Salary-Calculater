# Salary Pro Ultimate V3.6.0 — Security & Native Service Setup (සිංහල)

> **Free-first වැදගත් සටහන:** Offline salary/leave calculator, Firebase Google sign-in සහ V3.6.0 Android on-device Google Calendar connection සඳහා Firebase Cloud Functions deploy කිරීම අවශ්‍ය නැහැ. පහත Functions secrets optional server-side features සඳහා පමණයි. Paid/Blaze service එකක් සක්‍රිය කිරීමට පෙර වියදම් සහ අවශ්‍යතාව තහවුරු කරන්න.

> **Secret දෙක පටලවාගන්න එපා:** `GOOGLE_SERVICES_JSON` යනු GitHub → Settings → Secrets and variables → Actions තුළ තබන Android build secret එකයි. එය Secret Manager හි Functions secret එකක් නොවේ. V3.6.0 Android native Calendar route එකට `GOOGLE_OAUTH_CLIENT_SECRET` අවශ්‍ය නැහැ.


## 1. Master Password / AES-256-GCM

- පළමුව Settings → Security Center → Configure Master Password තෝරන්න.
- අවම අකුරු 12ක් ඇති වෙනම Master Password එකක් දෙවරක් ඇතුළත් කරන්න.
- සක්‍රිය කළ පසු device එකේ `salaryProUltimate` plain-text Local Storage එක ඉවත් කර, IndexedDB තුළ AES-256-GCM encrypted vault එක පමණක් තබාගනී.
- App එක නැවත විවෘත කළ විට Master Password එකෙන් vault එක unlock කළ යුතුය.
- Password එක අමතක වුණොත් OTP recovery backend එක සැකසී තිබිය යුතුය. Recovery key escrow එක නිසා developer/admin ට Cloud backup එක decrypt කළ හැකි බව දැනගන්න. මෙය end-to-end encryption නොවේ.
- සුරක්ෂිත backup එකක් download කළ හැක්කේ Settings → Data Management හරහාය. Vault ක්‍රියාත්මක වූ විට backup එක encrypted envelope එකකි.

## 2. Optional OTP / Cloud Vault recovery backend

මෙම කොටස අදාළ වන්නේ Master Password අමතක වූ විට server-side Cloud backup recovery, Authenticator TOTP, Email OTP හෝ SMS OTP අවශ්‍ය කරන අයට පමණි. **Offline Vault එක, සාමාන්‍ය Google login එක සහ Android V3.6.0 on-device Calendar import එක සඳහා මෙය අවශ්‍ය නැහැ.**

Cloud Functions deploy කිරීම සඳහා මෙම project setup එකේ Firebase Blaze plan අවශ්‍ය වේ. Email OTP සඳහා SMTP provider එකක්ද, SMS OTP සඳහා Twilio account එකක්ද අවශ්‍ය විය හැකි බැවින් මෙය සම්පූර්ණයෙන්ම free-first මාර්ගයක් නොවේ. එම වියදම් පිළිගන්නේ නැත්නම් මෙම කොටස සක්‍රිය නොකරන්න.

### Private recovery key — පැරණි matching key එක ආරක්ෂා කරන්න

- `www/vault-public-key.pem` යනු app එකට ඇතුළත් public key එකයි.
- `VAULT_RECOVERY_PRIVATE_KEY` secret එකේ private PEM එක එම public key එකටම ගැළපිය යුතුය.
- කලින් සකස් කළ key pair එකක් තිබේ නම් අලුත් pair එකක් generate නොකරන්න. Secret එකේ පැරණි version එකක් තිබේ නම් matching version එකම තෝරන්න.
- Key pair එක අලුතින් සකස් කිරීමෙන් පැරණි encrypted cloud backups නැවත ලබාගත නොහැකි වීමේ අවදානමක් ඇත. Private PEM එක GitHub repository එකට, ZIP එකට හෝ chat එකට upload/paste නොකරන්න.

අලුත් deployment එකක් ආරම්භ කරන්නේ නම් පමණක් project root එකේ:

```bash
node scripts/generate-vault-recovery-keys.js
```

මෙය public සහ private keys දෙකම නිර්මාණය කරයි. Private PEM එක Git-tracked project folder එකෙන් පිටත ආරක්ෂිතව තබන්න; public key එක පමණක් app source එකට ඇතුළත් කරන්න.

### Optional Firebase Functions secrets

පහත secret names අදාළ feature එක භාවිතා කරන විට පමණක් සකසන්න:

| Secret name | භාවිතය |
|---|---|
| `VAULT_RECOVERY_PRIVATE_KEY` | Cloud Vault recovery / admin decrypt |
| `OTP_PEPPER` | Server-side Vault TOTP සහ Email/SMS OTP protection |
| `EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT`, `EMAIL_SMTP_USER`, `EMAIL_SMTP_PASSWORD`, `EMAIL_FROM` | Email OTP delivery |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | SMS OTP delivery |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | Functions තුළ server-side Google OAuth code/token exchange සඳහා පමණි; Android V3.6.0 on-device Calendar route එකට අවශ්‍ය නැහැ |
| `OPENAI_API_KEY` | Optional Sally cloud AI function |

`OTP_PEPPER` සඳහා අවම වශයෙන් random 32-byte secret එකක් භාවිතා කරන්න. පැරණි TOTP recovery seed තිබේ නම් මෙම අගය වෙනස් නොකරන්න; වෙනස් කළහොත් නැවත enroll කිරීමට සිදු විය හැක.

Optional server feature එකක් සක්‍රිය කිරීමට තීරණය කළ පසු පමණක් අදාළ secret prompts පුරවා:

```bash
cd functions
npm install
cd ..
firebase deploy --only functions
```

Functions runtime එක Node.js 22 ලෙස සකසා ඇත. Email/SMS OTP සඳහා 6-digit code, 5-minute expiry, 60-second resend delay සහ 5 attempts limit ඇත. Authenticator TOTP code එක 30-second window එකක් භාවිතා කරන අතර replay prevention ඇතුළත්ය. Email/phone recovery සඳහා Firebase Authentication user ගේ verified email/phone අවශ්‍ය වේ. Recovery සඳහා පළමුව එම user ගේ encrypted Cloud backup එක upload කර තිබිය යුතුය.

## 3. Google Calendar — Android V3.6.0 free on-device method

V3.6.0 Android app එකේ Google Calendar connection එක server auth-code exchange එකක් නොව, Android phone එක තුළම සිදුවන Google Play Services `AuthorizationClient` flow එකකි.

- WebView bridge: `src/native-auth.js` හි `SalaryProCalendarAuthorization`.
- Native Android bridge: `scripts/patch-android-calendar.py` මඟින් Capacitor sync එකෙන් පසු ජනනය වේ.
- Permission scope: `https://www.googleapis.com/auth/calendar.events.owned.readonly` (පරිශීලකයාගේම calendar events කියවීම පමණි).
- Google Play Services මඟින් short-lived access token එකක් ලැබේ; app එක Google Calendar API වෙත සෘජුව request යවයි.
- Token එක server-side refresh token එකක් ලෙස Firestore තුළ තබන්නේ නැත.
- **මෙම Android route එකට Firebase Functions, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` හෝ server authorization code අවශ්‍ය නැහැ.**

Settings → Google Calendar තුළ Connect Calendar තෝරා Salary Pro sign-in එකට සමාන Google account එක තෝරන්න. ඊට පසු වත්මන් මාසය හෝ historical months import කරන්න. Web/PWA fallback එක browser popup/session token භාවිතා කරයි; browser එක නැවත විවෘත කළ විට reconnect කිරීමට සිදු විය හැක.

Google sign-in සඳහා Android Firebase app configuration එක වෙනමය: GitHub Actions secret `GOOGLE_SERVICES_JSON`, package `lk.salarypro.ultimate` සහ build signing SHA-1 එක නිවැරදිව ගැළපිය යුතුය. Google Calendar API එක project එකේ enable කර තිබිය යුතු අතර import කිරීමේදී internet අවශ්‍ය වේ.

## 4. Authenticator App Vault Recovery (TOTP)

Settings → Security Center → Set up Authenticator for Vault recovery තෝරන්න. QR code එක Google Authenticator, Microsoft Authenticator හෝ Aegis මඟින් scan කර, එම app එකෙන් ලැබෙන 6-digit code එක ඇතුළත් කර Verify කරන්න. මෙය Firebase sign-in MFA setup එකෙන් වෙනම recovery factor එකකි. Vault අමතක වුණොත් Unlock පිටුවේදී sign-in කර Authenticator recovery OTP තෝරාගෙන current code එක ඇතුළත් කරන්න. Code එක 30-second TOTP window එකකට සීමා වන අතර නැවත භාවිත කළ නොහැක; attempts 5 ඉක්මවූ විට විනාඩි 10 lockout එකක් ඇත. Firebase server එක seed එක encrypt කර Firestore හි server-only collection එකක ගබඩා කරයි.

## 5. Firebase Auth MFA

- Firebase Console → Authentication → Settings → Upgrade to Identity Platform. Firebase Sign-in TOTP සහ SMS MFA සඳහා මෙය අවශ්‍යයි; Identity Platform හි pricing/usage limits වෙනස් වන නිසා upgrade කිරීමට පෙර ඒවා පරීක්ෂා කරන්න. TOTP සහ Phone MFA provider enable කරන්න. SMS MFA සඳහා billing/quotas, SMS region policy සහ authorized domainsද සකසන්න. Separate Vault Authenticator recovery (Cloud Functions TOTP) සඳහා Identity Platform sign-in TOTP enrollment එක අනිවාර්ය නොවේ; නමුත් Firebase sign-in MFA feature එකට අවශ්‍ය වේ.
- Email/Password හෝ Google provider enable කර, email verification අවශ්‍ය බව තහවුරු කරන්න.
- SMS MFA භාවිතා කරනවා නම් Phone provider enable කර billing/quotas සහ authorized domains පරීක්ෂා කරන්න.
- Settings → Two-Factor Authentication යටතේ Authenticator App හෝ SMS factor enroll කරන්න. Google/Microsoft Authenticator වැනි TOTP factor එක Sign-in challenge එකේදී තහවුරු කර, ඉන්පසු verified account email/SMS OTP එකෙන් Vault recovery ආරම්භ කළ හැක.
- Email OTP යනු Firebase Auth MFA factor එකක් නොවේ; මෙහි Email OTP එක Vault recovery callable function එක හරහා යයි.

## 6. Notifications

Android 13+ හි Notification permission අවශ්‍යයි. Android 12+ exact alarm සීමා තිබිය හැක; පරිශීලකයා system settings තුළ exact alarms අක්‍රිය කළ හැක. Settings → Notifications තුළ reminder වේලාවන් තෝරා Save & Schedule කරන්න.

## 8. Data visibility / admin

Cloud backup එක AES-GCM ciphertext ලෙස තබාගනී. සාමාන්‍ය Firestore read එකෙන් plaintext නොපෙනේ. කලින් ඉල්ලා තිබූ developer/admin access එක `adminReadUserData` callable function හරහා පමණක් ලබාදේ. එම කියවීම audit log එකකට ලියයි. Recovery private key එක Firebase Functions secret එකක් වන නිසා, එයට access ඇති project owner/admin කෙනෙකුට සියලු encrypted backup decrypt කළ හැක. එබැවින් මෙම setup එක දේශීය/Cloud storage encryption ලබාදෙන නමුත් developer වෙතින් end-to-end privacy ලබාදෙන්නේ නැත.


## 9. Android notification permissions සහ Google Calendar plugin

- Android 13+ හි Notification permission පළමු reminder schedule කරන විට ඉල්ලයි.
- Android 12+ exact alarm permission අවශ්‍ය විය හැක. Android Settings → Apps → Salary Pro → Alarms & reminders තුළ අවසරය enable කරන්න. මෙය off නම් Android reminder වේලාව ප්‍රමාද කළ හැක.
- V3.6.0 Android Calendar bridge එක `SalaryProCalendarAuthorization` ලෙස register වේ. Build workflow එක `npx cap sync android` පසු `scripts/patch-android-calendar.py` ධාවනය කර native plugin එක එකතු කරයි.
- Native Calendar connection/import එක Google Play Services AuthorizationClient සහ short-lived on-device token භාවිතා කරයි. එය Firebase Functions වෙත Calendar authorization code එකක් යවන්නේ නැත.
- `GOOGLE_OAUTH_CLIENT_ID` සහ `GOOGLE_OAUTH_CLIENT_SECRET` යනු Functions තුළ වෙනම server-side/legacy token broker feature එකකට පමණි; සාමාන්‍ය V3.6.0 Android Calendar import එකට ඒවා සකසන්න අවශ්‍ය නැහැ.

## 10. Deploy and verify

සාමාන්‍ය offline app, Firebase Google sign-in සහ Android V3.6.0 native Calendar connection සඳහා Cloud Functions deploy කිරීම අවශ්‍ය නැහැ.

Optional remote Vault recovery / Email-SMS OTP / server-side token broker features සක්‍රිය කිරීමට පමණක් අදාළ secrets සකසා Functions deploy කරන්න. Firestore Cloud Sync භාවිතා කරන විට consent, Firestore rules සහ backup/restore verification වෙනම සකසන්න. Paid plan එකකට යාමට පෙර billing සහ usage limits පරීක්ෂා කරන්න.

Android APK install කර test account එකකින් Google sign-in, Calendar connect/import, Master Password unlock, biometric lock, local notifications, screen-capture toggle, offline calculations සහ JSON/encrypted backup restore වෙන වෙනම පරීක්ෂා කරන්න. Production payroll data භාවිතයට පෙර වෙනම test backup එකක restore එක සාර්ථක බව තහවුරු කරන්න.

## 11. Android vs iOS support notes

- මෙම ZIP එකේ GitHub Actions workflow එක Android APK build එක සඳහාය. Native Google Calendar on-device AuthorizationClient flow එක Android plugin capability එක මත පදනම් වේ. iOS සඳහා වෙනම iOS OAuth Client ID, reversed client URL scheme, iOS Capacitor project සහ Xcode build/test අවශ්‍යය.
- UI එක iPhone-inspired style එකට සකස් කර ඇතත්, Android APK එකක් තුළ iOS system APIs හෝ iOS native app එකක් බවට පත් නොවේ.


## 12. V3.6 UI සහ Smart Insights

- App එකට compact Liquid Glass / iOS-inspired surface, card hierarchy, navigation, settings cards සහ 44px touch targets එකතු කර ඇත.
- Dashboard හි Smart Insights panel එක අද දින සටහන්, OT පැය/ඇස්තමේන්තුගත OT ගෙවීම, ඉතිරි Casual/Medical leave, ඇස්තමේන්තුගත net salary සහ යෝජිත ඊළඟ ක්‍රියාව පෙන්වයි. මෙය දැනට සුරැකි local records මත ගණනය වන අතර නිල paysheet එකක් නොවේ.
- Sinhala/English dictionary එකට Smart Insights labels එක් කර ඇත.
