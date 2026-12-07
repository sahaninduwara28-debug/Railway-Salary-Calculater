# Salary Pro Ultimate — Release Signing Setup (සිංහල)

මෙම ක්‍රියාවලිය v3.5.6 Build #341 commit එකෙන් වෙනම branch එකක සකස් කර ඇත. Debug signing key එක සහ public beta/release signing key එක වෙන්ව භාවිතා වේ.

## 1. Release keystore එක ඔබේම ආරක්ෂිත උපාංගයක සාදන්න

Android Studio සමඟ එන JDK හි `keytool` භාවිතා කරන්න. PowerShell හෝ Terminal එකක පහත command එක ධාවනය කරන්න:

```bash
keytool -genkeypair -v -keystore salarypro-release.jks -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 -alias salarypro-release
```

- ශක්තිමත්, වෙනත් සේවාවක භාවිතා නොකරන password එකක් තෝරන්න.
- Keystore password සහ key password වෙන වෙනම තැබිය හැකියි.
- Alias එක `salarypro-release` ලෙස තබන්න.
- `salarypro-release.jks` සහ passwords ආරක්ෂිත offline backup ස්ථාන දෙකක තබාගන්න.
- Keystore එක GitHub repository එකට, chat එකට හෝ public storage එකකට කිසිවිටෙක upload කරන්න එපා.
- Key එක නැති වුණොත් direct APK distribution එකේ පසුව එම app එකට update අත්සන් කිරීම අසීරු/නොහැකි විය හැකියි. මෙය දිගුකාලීනව ආරක්ෂා කරන්න.

## 2. GitHub Actions Secrets සකසන්න

Repository → **Settings → Secrets and variables → Actions → New repository secret** වෙත යන්න.

පහත secrets හතර සාදන්න:

| Secret name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `salarypro-release.jks` ගොනුවේ Base64 අන්තර්ගතය |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | `salarypro-release` |
| `ANDROID_KEY_PASSWORD` | Key password |

Base64 අන්තර්ගතය සකස් කිරීම:

**Windows PowerShell**
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("salarypro-release.jks"))
```

**Linux**
```bash
base64 -w 0 salarypro-release.jks
```

**macOS**
```bash
base64 salarypro-release.jks | tr -d '\\n'
```

ලැබෙන දිගු Base64 string එක පමණක් `ANDROID_KEYSTORE_BASE64` secret එකට paste කරන්න. එය chat message එකක හෝ repository file එකක දාන්න එපා.

දැනට Android build එකට අවශ්‍ය `GOOGLE_SERVICES_JSON` secret එකත් repository එකේ සකසා තිබිය යුතුයි.

## 3. Firebase Android certificate fingerprint ලියාපදිංචි කිරීම

පළමු signed build එකේ `release-signing-fingerprint.txt` artifact එකෙන් SHA-1 සහ SHA-256 ලබාගන්න.

Firebase Console → Project settings → Your apps → Android app `lk.salarypro.ultimate` → SHA certificate fingerprints යටතේ SHA-1 සහ SHA-256 දෙකම එකතු කරන්න.

ඉන්පසු Firebase වෙතින් අලුත් `google-services.json` download කර GitHub Actions හි `GOOGLE_SERVICES_JSON` secret එක update කරන්න. මෙය Google sign-in සහ Calendar OAuth ක්‍රියාකාරීත්වයට වැදගත්ය.

## 4. Signed Beta build එක සකස් කිරීම

මෙම branch එකේ PR එක main branch එකට review කර merge කළ පසු:

1. Actions → **Build and Publish Signed Android Beta** තෝරන්න.
2. Tag name එක `v3.5.6-beta.1` ලෙස තබන්න.
3. පළමු run එකේ `publish_public_beta` OFF තබන්න.
4. Build එකෙන් ලැබෙන APK සහ fingerprint artifact පරීක්ෂා කරන්න.
5. Firebase SHA-1/SHA-256 එකතු කර `GOOGLE_SERVICES_JSON` secret එක update කරන්න.
6. Workflow නැවත ධාවනය කර `publish_public_beta` ON කරන්න. සියලු tests සහ signing verification සාර්ථක නම් පමණක් GitHub Public Pre-release එක සාදනු ඇත.

## 5. දැනට Debug APK එක භාවිතා කරන අයට වැදගත්

Release keystore එක Debug keystore එකට වෙනස් බැවින්, එකම package name එක තිබුණත් Debug-signed APK එක මත Release-signed APK එක සාමාන්‍ය update එකක් ලෙස install කළ නොහැක.

**පළමුව app එක තුළින් backup එකක් export කර එය වෙනම ආරක්ෂිත ස්ථානයක තබාගන්න. Restore පරීක්ෂණයක් කර දත්ත ආරක්ෂිත බව තහවුරු කරන තුරු පවතින app එක uninstall කරන්න එපා.** Uninstall කළොත් device-local records මැකී යා හැකියි.

## 6. මෙම වෙනස්කමේ සීමාව

මෙම release pipeline එක app source, salary calculations, #243 baseline හෝ දැනට තිබෙන Debug build workflow එක වෙනස් නොකරයි. Release build එක වෙනම manual workflow එකකින් නිපදවයි. Public prerelease එකක් publish වන්නේ signing verification ඇතුළු සියලු පියවර සාර්ථක වී, workflow input එක පැහැදිලිව ON කළ විට පමණි.
