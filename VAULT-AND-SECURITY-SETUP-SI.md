# Salary Pro Ultimate — Security & Native Service Setup (සිංහල)

## 1. Master Password / AES-256-GCM

- පළමුව Settings → Security Center → Configure Master Password තෝරන්න.
- අවම අකුරු 12ක් ඇති වෙනම Master Password එකක් දෙවරක් ඇතුළත් කරන්න.
- සක්‍රිය කළ පසු device එකේ `salaryProUltimate` plain-text Local Storage එක ඉවත් කර, IndexedDB තුළ AES-256-GCM encrypted vault එක පමණක් තබාගනී.
- App එක නැවත විවෘත කළ විට Master Password එකෙන් vault එක unlock කළ යුතුය.
- Password එක අමතක වුණොත් OTP recovery backend එක සැකසී තිබිය යුතුය. Recovery key escrow එක නිසා developer/admin ට Cloud backup එක decrypt කළ හැකි බව දැනගන්න. මෙය end-to-end encryption නොවේ.
- සුරක්ෂිත backup එකක් download කළ හැක්කේ Settings → Data Management හරහාය. Vault ක්‍රියාත්මක වූ විට backup එක encrypted envelope එකකි.

## 2. OTP recovery backend (Authenticator / Email / SMS)

මෙම functions සඳහා Firebase Functions deploy කිරීම අවශ්‍යයි. Email සඳහා SMTP service එකක් (උදා: SendGrid SMTP) සහ SMS සඳහා Twilio account එකක් අවශ්‍යය. Authenticator Vault recovery සඳහා TOTP enrollment Functions ද ඇතුළත්ය. ඔබගේ credentials ZIP එකට හෝ GitHub code එකට දමන්න එපා.

### RSA recovery-key pair එක සාදන්න

Project root එකේ terminal එකක:

```bash
node scripts/generate-vault-recovery-keys.js
```

**මෙම project ZIP එකේ public key එක දැනටමත් ඇතුළත් කර ඇත.** Private key එක වෙනම ආරක්ෂිත ගොනුවක් ලෙස ලබාදේ; එය GitHub වෙත upload නොකරන්න. Private key එක පමණක් Firebase Secret ලෙස set කරන්න. Key pair එක නැවත generate කළොත් public key සහ private key දෙකම එකවර update කර Functions secret නැවත set/deploy කළ යුතුය.

`www/vault-public-key.pem` GitHub වෙත upload කළ හැක. Private key එක වෙනම ලැබෙන `salarypro-vault-recovery-private.pem` ගොනුවෙන් ලබාගෙන Firebase Secret prompt එකට paste කරන්න. එය project folder එකට හෝ GitHub වෙත දමන්න එපා.

### Firebase Functions secrets සකසන්න

Firebase CLI install/login කරලා පහත secrets සකසන්න. Cloud Functions deploy කිරීම සඳහා Firebase project එක Blaze billing plan එකට යා යුතුය; භාවිතයට අනුව වියදම් ඇති විය හැකි නිසා budget alerts සකසන්න. Secret prompts එකකට එකක් ලෙස paste කරන්න:

```bash
firebase functions:secrets:set VAULT_RECOVERY_PRIVATE_KEY
firebase functions:secrets:set OTP_PEPPER
firebase functions:secrets:set EMAIL_SMTP_HOST
firebase functions:secrets:set EMAIL_SMTP_PORT
firebase functions:secrets:set EMAIL_SMTP_USER
firebase functions:secrets:set EMAIL_SMTP_PASSWORD
firebase functions:secrets:set EMAIL_FROM
firebase functions:secrets:set TWILIO_ACCOUNT_SID
firebase functions:secrets:set TWILIO_AUTH_TOKEN
firebase functions:secrets:set TWILIO_FROM
firebase functions:secrets:set GOOGLE_OAUTH_CLIENT_ID
firebase functions:secrets:set GOOGLE_OAUTH_CLIENT_SECRET
```

`VAULT_RECOVERY_PRIVATE_KEY` සඳහා වෙනම ලබාදුන් `salarypro-vault-recovery-private.pem` ගොනුවේ සම්පූර්ණ PEM අන්තර්ගතය paste කරන්න. දේශීයව key file එක තබාගත යුතු නම් Git-tracked project folder එකෙන් පිටත තබන්න. `OTP_PEPPER` සඳහා අවම වශයෙන් random 32-byte secret එකක් භාවිතා කරන්න. උදාහරණයක් ලෙස terminal එකේ `openssl rand -hex 32` ධාවනය කර ලැබෙන අගය secret prompt එකට paste කරන්න. OTP එකක් එකවර භාවිතා කළ පසුත් 60-second resend cooldown එක පවතී.

ඉන්පසු:

```bash
cd functions
npm install
cd ..
firebase deploy --only functions
```

Functions runtime එක Node.js 22 ලෙස සකසා ඇත. Node.js 20 runtime එක 2026-10-30 දින decommission වූ බැවින් එය නැවත සකසන්න එපා. `OTP_PEPPER` එක Email/SMS OTP HMAC සඳහාත් Authenticator recovery seed encryption සඳහාත් භාවිතා වේ; එය වෙනස් කළහොත් දැනට enroll කළ Vault Authenticator recovery seeds නැවත enroll කළ යුතුය.

Email/SMS OTP එකට 6-digit code, 5-minute expiry, 60-second resend delay සහ 5 attempts limit ඇත. Authenticator OTP එක 30-second TOTP counter එකක් භාවිතා කරන අතර code එක නැවත භාවිතා කළ නොහැක. Email/phone recovery සඳහා Firebase Authentication user ගේ verified email/phone අනිවාර්ය වේ. Security Center හි “Allow OTP vault recovery” switch එක Cloud Functions මඟින් server-side සුරැකේ. OFF කළ විට Authenticator, Email සහ SMS මාර්ග තුනම backend එකෙන් අවහිර වේ; ON කළ විට නැවත enable වේ. Firebase sign-in MFA enrollment එක වෙනම පවතී; Vault recovery switch එක එය අක්‍රිය නොකරයි. Recovery callable එක OTP එක ලබාගත් signed-in UID එකේ Cloud backup envelope එකම පමණක් decrypt කරයි; වෙනත් user කෙනෙකුගේ backup envelope එකක් යොදාගත නොහැක. OTP recovery සඳහා පළමුව තමන්ගේ encrypted backup එක Cloud Sync මඟින් upload කර තිබිය යුතුය.

## 3. Google Calendar native authorization

Native sign-in සඳහා Google web OAuth Client ID එක සහ Calendar API scope එක අවශ්‍යයි. Cloud Function එකට authorization code exchange කරන්න OAuth client secret එක ද අවශ්‍ය වේ. Android build එකේ Web OAuth client ID එක `google-services.json` හි type 3 client එකට ගැළපිය යුතුය:

```bash
firebase functions:secrets:set GOOGLE_OAUTH_CLIENT_ID
firebase functions:secrets:set GOOGLE_OAUTH_CLIENT_SECRET
```

Google Cloud Console එකේ Google Calendar API enable කරන්න. `https://www.googleapis.com/auth/calendar.readonly` sensitive scope එකක් නිසා public release එකට Google OAuth verification අවශ්‍ය විය හැක. Functions deploy කරන්න.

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

- Android 13+ notification permission පළමු reminder schedule කරන විට ඉල්ලයි.
- Android 12+ exact alarm permission අවශ්‍ය විය හැක. Android Settings → Apps → Salary Pro → Alarms & reminders තුළ අවසරය enable කරන්න. මෙය off නම් Android reminder වේලාව ප්‍රමාද කළ හැක.
- Native Calendar authorization සඳහා Android හි `@shardev/capacitor-google-auth` plugin එක භාවිතා කර server authorization code එක Firebase Function වෙත යවයි. iOS native server-code exchange එක තවම සකසා නැත; iOS හි දැනට web version භාවිතා කරන්න. Refresh token එක පමණක් server-side `calendarTokens` collection එකේ තබයි; app localStorage තුළ refresh token නොතබයි.
- Google Cloud Console එකේ Calendar API enable කර Web OAuth client secret එක Firebase Functions secrets තුළ පමණක් තබන්න. Client secret එක APK හෝ GitHub source එකට දමන්න එපා.
- Google Calendar connection එක disconnect කළ විට server refresh token revoke කර delete කරයි.

## 10. Deploy and verify

```bash
firebase deploy --only firestore:rules,functions
```

පළමුව Firebase secrets සියල්ල සකසා Functions deploy කරන්න. ඉන්පසු GitHub Actions → Build Android APK → Run workflow. APK install කර test account එකකින් Master Password setup, app restart/unlock, Authenticator enrollment, Email/SMS recovery, notification test සහ Google Calendar connection වෙන වෙනම පරීක්ෂා කරන්න. Production payroll data භාවිතයට පෙර encrypted JSON backup එකක් ලබාගෙන restore test කරන්න.


## 10. Android vs iOS support notes

- මෙම ZIP එකේ GitHub Actions workflow එක Android APK build එක සඳහාය. Native Google Calendar server-authorization-code flow එක Android plugin capability එක මත පදනම් වේ. iOS සඳහා වෙනම iOS OAuth Client ID, reversed client URL scheme, iOS Capacitor project සහ Xcode build/test අවශ්‍යය.
- UI එක iPhone-inspired style එකට සකස් කර ඇතත්, Android APK එකක් තුළ iOS system APIs හෝ iOS native app එකක් බවට පත් නොවේ.


## 11. V3.5 UI සහ Smart Insights

- App එකට compact Liquid Glass / iOS-inspired surface, card hierarchy, navigation, settings cards සහ 44px touch targets එකතු කර ඇත.
- Dashboard හි Smart Insights panel එක අද දින සටහන්, OT පැය/ඇස්තමේන්තුගත OT ගෙවීම, ඉතිරි Casual/Medical leave, ඇස්තමේන්තුගත net salary සහ යෝජිත ඊළඟ ක්‍රියාව පෙන්වයි. මෙය දැනට සුරැකි local records මත ගණනය වන අතර නිල paysheet එකක් නොවේ.
- Sinhala/English dictionary එකට Smart Insights labels එක් කර ඇත.
