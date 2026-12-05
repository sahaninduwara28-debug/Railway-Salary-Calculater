# Admin MFA Recovery Policy (Sinhala)

## අරමුණ
Salary Pro Admin Dashboard සඳහා Authenticator MFA භාවිතා කරන විට Admin ගිණුම අහිමි වීමේ අවදානම අඩු කිරීම.

## 1. සාමාන්‍ය භාවිතය
- ප්‍රධාන Authenticator factor එකක් සහ වෙනම device එකක backup Authenticator factor එකක් enroll කරන්න.
- Firebase Identity Platform එක user account එකකට second factors 5ක් දක්වා සහාය දක්වයි. Admin UI එකෙන් උපරිම 5ක් දක්වා enroll කළ හැක.
- Backup factor එක වෙනම phone/device එකක තබන්න. එකම device එකේ duplicate account එකක් backup එකක් ලෙස නොසලකන්න.
- Authenticator secret key එක enrollment වෙලාවේ පමණක් පෙන්වයි. එය password manager එකක් වැනි ආරක්ෂිත ස්ථානයක සුරැකීම ගැන සැලකිලිමත් වන්න. Chat, email හෝ screenshots හරහා share නොකරන්න.
- Recovery codes Firebase විසින් ස්වයංක්‍රීයව නිකුත් නොකරයි.

## 2. එක් Authenticator එකක් නැතිවූ විට
- තවමත් enroll කර ඇති වෙනත් Authenticator factor එකකින් sign in වන්න.
- Admin Security → MFA වෙත ගොස් නව backup Authenticator factor එකක් enroll කරන්න.
- අහිමි වූ device එකේ access revoke කිරීම සහ Google account/device security පරීක්ෂා කිරීම කරන්න.

## 3. සියලු Authenticator factors අහිමි වූ විට
Firebase Identity Platform තුළ built-in second-factor recovery bypass එකක් නැත. Password reset කිරීමෙන් MFA challenge එක ඉවත් නොවේ.

මෙම අවස්ථාවේදී:
1. Admin Dashboard හරහා MFA bypass endpoint එකක් හෝ public recovery link එකක් භාවිතා නොකරන්න.
2. Project owner විසින් Admin identity එක වෙනත් විශ්වාසදායක සාක්ෂි මඟින් තහවුරු කළ යුතුය.
3. Firebase Authentication / Identity Platform Admin SDK හෝ Google Cloud support process එකක් හරහා MFA factor reset කිරීම සිදු කළ යුතුය.
4. TOTP factor reset කිරීම සඳහා භාවිතා කරන Admin SDK/API ක්‍රමය staging/test project එකක පළමුව පරීක්ෂා කළ යුතුය. Production account එකක සෘජුව අත්හදා නොබලන්න.
5. Reset කිරීමෙන් පසු Admin ගිණුම නැවත sign in කර Authenticator factors දෙකක් enroll කර, audit record එකක් තබන්න.

## 4. ආරක්ෂක සීමා
- Admin MFA enforcement private user directory, private backup reads, raw-data view සහ JSON export සඳහා server-side ක්‍රියාත්මක වේ.
- Recovery සඳහා unauthenticated callable endpoint එකක් නිර්මාණය නොකරන්න.
- MFA enforcement deploy කිරීමට පෙර backup factor දෙකක් සහ recovery runbook එකක් පරීක්ෂා කළ යුතුය.
- Firebase Identity Platform TOTP සඳහා project-level configuration අවශ්‍ය වේ. එය සක්‍රිය කර නොමැති නම් Admin UI enrollment ක්‍රියා නොකරයි.

## References
- Firebase TOTP MFA: https://firebase.google.com/docs/auth/web/totp-mfa
- Firebase MFA recovery guidance: https://cloud.google.com/identity-platform/docs/work-with-mfa-users
- Firebase Admin MFA user management: https://firebase.google.com/docs/auth/admin/manage-mfa-users
