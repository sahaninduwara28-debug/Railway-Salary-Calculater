#!/usr/bin/env python3
"""Idempotently add runtime notification and exact-alarm permissions."""
from pathlib import Path
import sys
root=Path(__file__).resolve().parents[1]
manifest=root/'android'/'app'/'src'/'main'/'AndroidManifest.xml'
if not manifest.exists():
    raise SystemExit('ERROR: AndroidManifest.xml not found. Run npx cap sync android first.')
s=manifest.read_text(encoding='utf-8')
permissions=[
 'android.permission.INTERNET',
 'android.permission.POST_NOTIFICATIONS',
 'android.permission.SCHEDULE_EXACT_ALARM',
]
for permission in permissions:
    tag=f'<uses-permission android:name="{permission}" />'
    if permission not in s:
        marker='<application'
        if marker not in s: raise SystemExit('ERROR: Could not locate application tag in AndroidManifest.xml')
        s=s.replace(marker,tag+'\n    '+marker,1)
manifest.write_text(s,encoding='utf-8')
print('Android notification permissions configured (runtime notification permission and optional exact alarms).')
