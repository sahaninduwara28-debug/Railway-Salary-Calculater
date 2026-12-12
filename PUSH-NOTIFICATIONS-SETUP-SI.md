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
2. GitHub Actions හි දැනටමත් Firebase Hosting deployment සඳහා භාවිත කරන `FIREBASE_SERVICE_ACCOUNT` repository secret එකම notification sender එක භාවිත කරයි. Service-account JSON එක repository file එකක් ලෙස commit නොකරන්න.
3. එම service account එකට Firebase Cloud Messaging API එක භාවිත කිරීමට `Firebase Cloud Messaging API Admin` IAM role එක දෙන්න. Google Cloud project එකේ Firebase Cloud Messaging API enabled විය යුතුය.
4. Project ID එක workflow එකේ `railway-salary-calculato-1fd86` ලෙස පරීක්ෂා කරයි. Secret එකේ `project_id` එක ඊට නොගැළපේ නම් workflow notification step එක නවතී.
5. Release workflow එක APK upload / GitHub Release publish කිරීමෙන් පසු පමණක් notification එක යවයි.

## පළමු enable කිරීම

Push subscription code එක V3.6.12 සිට ඇතුළත් වේ. V3.6.11 හෝ ඊට පෙර APK එකේ FCM topic subscription නැති නිසා එම පැරණි version වලට V3.6.12 alert එක නොලැබේ. පළමුව V3.6.12 install කර app එක අවම වශයෙන් එක් වරක් විවෘත කර notification permission ලබා දිය යුතුය. ඉන්පසු නිකුත් කරන release වලට update alerts ලැබේ.

Android Settings තුළ Salary Pro notification permission අක්‍රිය කළහොත් update alerts නොපෙන්වයි. App එක offline-first ලෙසම ක්‍රියා කරයි; push subscription සඳහා පමණක් internet අවශ්‍ය වේ.
