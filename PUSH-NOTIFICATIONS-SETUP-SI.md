# Salary Pro – Release Push Notifications (සිංහල)

## ක්‍රියා කරන ආකාරය

- Android app එකේ notification permission ලබා දී ඇති device එක පමණක් `salary-pro-updates` FCM topic එකට subscribe වේ.
- App startup එකේදී කලින් අවසර ලබා දී තිබේ නම් subscription එක නැවත තහවුරු කරයි. අන්තර්ජාලය නැතිනම් app startup අවහිර නොකර පසුව නැවත උත්සාහ කරයි.
- Android notifications සඳහා `salary_pro_updates_v1` channel එක භාවිත කරයි. එයට app එකේ නිර්මාණය කළ `salarypro_notification_chime` notification sound එක යොදයි.
- Android app එක foreground එකේ තිබෙන විටත් update alert එකක් පෙන්වීමට local notification fallback එකක් ඇත.
- Release APK එක GitHub Releases වෙත publish වූ පසු එම workflow එකම FCM topic එකට update alert එක යවයි.
- Notification එකේ release version සහ public release URL පමණක් යවයි. Salary, attendance, OT, leave, paysheet හෝ profile records FCM වෙත යවන්නේ නැත.

## GitHub / Firebase configuration

1. Android Firebase app එකේ package ID සහ `google-services.json` දැනට භාවිත කරන Railway Salary Pro Firebase project එකම භාවිත කරන්න.
2. Firebase Console → Project settings → Service accounts වෙතින් හෝ Google Cloud IAM → Service Accounts වෙතින් `salary-pro-fcm-sender` නමින් වෙනම service account එකක් සාදන්න. Hosting deployer හෝ Firebase Admin SDK default account එකට මෙම role එක එකතු නොකරන්න.
3. අලුත් account එකට පමණක් `Firebase Cloud Messaging API Admin` (`roles/firebasecloudmessaging.admin`) IAM role එක දෙන්න. Google Cloud project එකේ Firebase Cloud Messaging API enabled විය යුතුය.
4. එම account එක සඳහා JSON key එකක් සාදා, එහි මුළු JSON අන්තර්ගතය GitHub repository Settings → Secrets and variables → Actions වෙත `FIREBASE_FCM_SERVICE_ACCOUNT` නමින් New repository secret එකක් ලෙස සුරකින්න. JSON key එක chat, screenshot, Git repository හෝ සාමාන්‍ය file එකකට commit නොකරන්න.
5. Hosting සඳහා තිබෙන `FIREBASE_SERVICE_ACCOUNT` secret එක වෙනස් නොකරන්න. Workflow එක FCM යැවීමට වෙනම `FIREBASE_FCM_SERVICE_ACCOUNT` secret එක භාවිත කරයි.
6. Project ID එක workflow එකේ `railway-salary-calculato-1fd86` ලෙස පරීක්ෂා කරයි. Secret එකේ `project_id` එක ඊට නොගැළපේ නම් workflow notification step එක නවතී.
7. Release workflow එක APK upload / GitHub Release publish කිරීමෙන් පසු පමණක් notification එක යවයි.
8. Production release එකකට පෙර GitHub Actions විසින් FCM HTTP v1 API හි `validate_only=true` request එකක් යවයි. මෙය `cloudmessaging.messages.create` permission සහ payload එක පරීක්ෂා කරන අතර කිසිදු notification එකක් deliver නොකරයි.

## Release-Test APK (production usersට නොයවන පරීක්ෂණ build එක)

- Feature branch එකෙන් `release-test/v3.6.14` නමින් වෙනම test branch එකක් සාදා එයට commit එකක් push කළ විට Release-Test build එක ස්වයංක්‍රීයව ධාවනය වේ.
- මෙය දැනට තිබෙන production signing key එකෙන් APK එක build කරයි; එබැවින් දැනට install කර ඇති release-signed Salary Pro app එක update කර පරීක්ෂා කළ හැක.
- Artifact එක `Salary-Pro-Android-Release-Test-V3.6.14` නමින් ලැබේ.
- මෙම mode එක Firebase FCM `validate_only` පරීක්ෂණය කරයි; GitHub Release publish කිරීම සහ subscribed users වෙත notification යැවීම අක්‍රියයි. `SALARY_PRO_PUBLISH_RELEASE` guard එක release-test branch එකට true නොවේ.
- පළමු පරීක්ෂණයට පෙර backup එකක් ගන්න. APK එක install කර app එක විවෘත කර Android notification permission ලබාදෙන්න.
- Release-Test V3.6.14 APK එකත් Production V3.6.14 APK එකත් එකම versionCode සහ production signing key එක භාවිත කරයි. එබැවින් test phone එකට V3.6.14 Release-Test APK එක install කළ පසු එම phone එකට V3.6.14 Production APK එක නැවත update එකක් ලෙස install කිරීමට අවශ්‍ය නොවේ; එය V3.6.14 code එකම පරීක්ෂා කරන device එකයි. ඊළඟ නව version එක V3.6.15 හෝ ඊට වැඩි විය යුතුය.

## පළමු enable කිරීම

Push subscription code එක V3.6.12 Release-Test build එකෙන් පළමුව පරීක්ෂා කර ඇති අතර V3.6.14 Production build එකේද ඇතුළත් වේ. V3.6.11 හෝ ඊට පෙර නිල APK භාවිත කරන අයට V3.6.14 update notification එක නොලැබේ; එම පැරණි APK වල FCM topic subscription code නැත. ඔවුන්ට පළමු upgrade එක සඳහා App එකේ පවතින Settings → App Updates ක්‍රමය හෝ නිල download page එක භාවිත කළ යුතුය. V3.6.14 install කර App එක විවෘත කර notification permission ලබාදුන් පසු ඉදිරි releases සඳහා FCM update alerts ලැබේ. Release-Test V3.6.12 යනු නිල Public Release එකක් නොවේ.

Android Settings තුළ Salary Pro notification permission අක්‍රිය කළහොත් update alerts නොපෙන්වයි. App එක offline-first ලෙසම ක්‍රියා කරයි; push subscription සඳහා පමණක් internet අවශ්‍ය වේ.


## Production release ආරක්ෂාව

- `SALARY_PRO_PUBLISH_RELEASE` true වන්නේ `release/v*` branch එකකට push කළ විට පමණි. Workflow Dispatch මඟින් `release` හෝ `demo` build එකක් ආරම්භ කළද Release එකක් publish නොකරයි.
- Production branch එකේ APK build එකට පෙර FCM `validate_only=true` පරීක්ෂණය ක්‍රියාත්මක වේ. APK/Release publish කිරීමෙන් පසුව පමණක් topic notification එක යවයි.
- PR #26 දැනට `release/v3.6.11` branch එකට යොමු කර ඇත. එම branch එකට PR එක merge කළ විට `release/v*` workflow එක ස්වයංක්‍රීයව V3.6.14 Production Release එක publish කර FCM announcement එක යවයි. ඒ නිසා candidate build සහ device verification, PR review, සහ ඔබගේ අවසාන අනුමැතිය ලැබෙන තුරු PR එක merge නොකරන්න.


## Unified Notification Sound fix – V3.6.15

- Local Attendance, Salary, OT reminders, Sally reminders සහ Test Notification සියල්ල `salary_pro_reminders_sound_v7` channel එක භාවිත කරයි.
- V3.6.14 හි V6 channel settings Android විසින් පාලනය කරන බැවින්, එය වෙනස් නොකර V7 channel එකක් හඳුන්වා දෙයි.
- Startup එකේදී V6 channel එකට schedule කර තිබූ local reminders සහ Sally reminders හඳුනාගෙන V7 channel එකට migrate කරයි.
- FCM update announcements සඳහා `salary_pro_updates_v1` channel ID එක නොවෙනස්ව තබයි. එම channel එක Firebase Messaging සහ foreground Local Notifications දෙකෙන්ම register කරයි.
- Local Notifications permission එක Firebase Messaging permission එකෙන් වෙන්ව පරීක්ෂා කරයි. FCM permission failure එකක් නිසා local Test/Reminder scheduling නවත්වන්නේ නැත.
- FCM `salary-pro-updates` topic subscription එක වෙනම ක්‍රියා කරයි. Local reminders offline/local ලෙසම schedule වේ.


## V3.6.16 – Notification sound diagnostic

- Reminder channel එක V7 සිට `salary_pro_reminders_sound_v8` වෙත මාරු කර ඇත. Android channel settings පැරණි channel එකකින් අලුත් channel එකකට ගෙන යන්නේ නැත; V8 අලුතින් Local Notifications plugin එකෙන් පමණක් create කරයි.
- Reminder channel එක Firebase Messaging සහ Local Notifications plugins දෙකෙන්ම create නොකරයි. Firebase Messaging එක `salary_pro_updates_v1` update channel එකට පමණක් වෙන් කර ඇත.
- Smart Reminders හි `Test Sound Now` button එක schedule/AlarmManager නොමැතිව notification එක වහාම post කරයි. මෙය channel sound delivery එක සහ scheduled reminder delivery path එක වෙන් කර පරීක්ෂා කිරීමටයි.
- Sally reminders V7 සිට V8 channel එකට migrate කිරීම සඳහා sound migration version එක 6 කර ඇත.
- Existing Attendance, Salary, OT සහ Weekly reminders channel ID වෙනස් වීම හඳුනාගෙන නැවත schedule කරයි.
- මෙය Release-Test පමණි. GitHub Release publish කිරීම සහ FCM broadcast යැවීම අක්‍රියයි.
