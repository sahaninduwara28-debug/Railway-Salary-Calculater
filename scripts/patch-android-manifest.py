#!/usr/bin/env python3
"""Set diagnostic APK version and add only core network permission."""
from pathlib import Path
import sys
root=Path(__file__).resolve().parents[1]
manifest=root/'android'/'app'/'src'/'main'/'AndroidManifest.xml'
if not manifest.exists():
    raise SystemExit('ERROR: AndroidManifest.xml not found. Run npx cap sync android first.')
s=manifest.read_text(encoding='utf-8')
permissions=[
 'android.permission.INTERNET',
]
for permission in permissions:
    tag=f'<uses-permission android:name="{permission}" />'
    if permission not in s:
        marker='<application'
        if marker not in s: raise SystemExit('ERROR: Could not locate application tag in AndroidManifest.xml')
        s=s.replace(marker,tag+'\n    '+marker,1)
manifest.write_text(s,encoding='utf-8')
# Give this test APK an unmistakable version label in Android App Info.
gradle = root/'android'/'app'/'build.gradle'
if not gradle.exists():
    raise SystemExit('ERROR: app/build.gradle not found after Capacitor sync.')
g = gradle.read_text(encoding='utf-8')
if 'versionName' in g:
    g = __import__('re').sub(r'versionName\s+[^\n]+', 'versionName "3.5.2-auth-test"', g, count=1)
else:
    raise SystemExit('ERROR: Could not locate versionName in app/build.gradle.')
if 'versionCode' in g:
    g = __import__('re').sub(r'versionCode\s+\d+', 'versionCode 352', g, count=1)
gradle.write_text(g, encoding='utf-8')
print('Firebase-auth-only APK version set to 3.5.2-auth-test.')
