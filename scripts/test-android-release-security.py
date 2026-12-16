#!/usr/bin/env python3
"""Regression tests for Salary Pro Android Release manifest security policy."""
from pathlib import Path
import importlib.util

ROOT = Path(__file__).resolve().parents[1]


def load_script(filename: str, module_name: str):
    spec = importlib.util.spec_from_file_location(module_name, ROOT / "scripts" / filename)
    module = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(module)
    return module


patcher = load_script("patch-android-manifest.py", "salary_pro_manifest_patcher")
auditor = load_script("verify-android-release-security.py", "salary_pro_release_auditor")

SAFE_MANIFEST = """<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35" />
  <application android:allowBackup="false" android:debuggable="false" android:label="Salary Pro">
    <activity android:name="lk.salarypro.ultimate.MainActivity" android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
      </intent-filter>
    </activity>
    <activity android:name="com.google.firebase.auth.internal.GenericIdpActivity" android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="genericidp" android:host="firebase.auth" android:path="/" />
      </intent-filter>
    </activity>
    <activity android:name="com.google.firebase.auth.internal.RecaptchaActivity" android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="recaptcha" android:host="firebase.auth" android:path="/" />
      </intent-filter>
    </activity>
    <service android:name="com.google.android.gms.auth.api.signin.RevocationBoundService" android:exported="true" android:permission="com.google.android.gms.auth.api.signin.permission.REVOCATION_NOTIFICATION" />
    <receiver android:name="com.google.firebase.iid.FirebaseInstanceIdReceiver" android:exported="true" android:permission="com.google.android.c2dm.permission.SEND">
      <intent-filter><action android:name="com.google.android.c2dm.intent.RECEIVE" /></intent-filter>
    </receiver>
    <receiver android:name="androidx.profileinstaller.ProfileInstallReceiver" android:exported="true" android:permission="android.permission.DUMP">
      <intent-filter><action android:name="androidx.profileinstaller.action.INSTALL_PROFILE" /></intent-filter>
      <intent-filter><action android:name="androidx.profileinstaller.action.SKIP_FILE" /></intent-filter>
      <intent-filter><action android:name="androidx.profileinstaller.action.SAVE_PROFILE" /></intent-filter>
      <intent-filter><action android:name="androidx.profileinstaller.action.BENCHMARK_OPERATION" /></intent-filter>
    </receiver>
  </application>
</manifest>
"""


def expect_rejected(xml: str, phrase: str):
    try:
        auditor.audit_manifest_xml(xml)
    except RuntimeError as error:
        assert phrase in str(error), (phrase, str(error))
    else:
        raise AssertionError(f"Manifest should have been rejected for: {phrase}")


result = auditor.audit_manifest_xml(SAFE_MANIFEST)
assert result["min_sdk"] == 26
assert result["allow_backup"] == "false"
assert result["debuggable"] == "false"
assert len(result["exported_components"]) == 6

expect_rejected(SAFE_MANIFEST.replace('minSdkVersion="26"', 'minSdkVersion="24"'), "minSdkVersion")
expect_rejected(SAFE_MANIFEST.replace('allowBackup="false"', 'allowBackup="true"'), "allowBackup")
expect_rejected(SAFE_MANIFEST.replace('debuggable="false"', 'debuggable="true"'), "debuggable")
expect_rejected(
    SAFE_MANIFEST.replace('android:scheme="genericidp"', 'android:scheme="https"'),
    "GenericIdpActivity",
)
expect_rejected(
    SAFE_MANIFEST.replace('android:scheme="recaptcha"', 'android:scheme="https"'),
    "RecaptchaActivity",
)
expect_rejected(
    SAFE_MANIFEST.replace(
        'android:permission="com.google.android.gms.auth.api.signin.permission.REVOCATION_NOTIFICATION"',
        'android:permission="android.permission.INTERNET"',
    ),
    "RevocationBoundService",
)
expect_rejected(
    SAFE_MANIFEST.replace(
        'android:permission="com.google.android.c2dm.permission.SEND"',
        'android:permission="android.permission.INTERNET"',
    ),
    "FirebaseInstanceIdReceiver",
)
expect_rejected(
    SAFE_MANIFEST.replace(
        'android:permission="android.permission.DUMP"',
        'android:permission="android.permission.INTERNET"',
    ),
    "ProfileInstallReceiver",
)
expect_rejected(
    SAFE_MANIFEST.replace(
        "  </application>",
        '    <activity android:name="example.UnexpectedExport" android:exported="true" />\n  </application>',
    ),
    "Exported Android component allow-list mismatch",
)
expect_rejected(
    SAFE_MANIFEST.replace(
        '<category android:name="android.intent.category.LAUNCHER" />',
        '<category android:name="android.intent.category.DEFAULT" />',
    ),
    "MAIN/LAUNCHER",
)

BASE_MANIFEST = """<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:label="Salary Pro"></application>
</manifest>
"""
patched, changed = patcher.patch_manifest_text(BASE_MANIFEST)
assert changed
assert 'android:allowBackup="false"' in patched
for permission in patcher.REQUIRED_PERMISSIONS:
    assert patched.count(permission) == 1
patched_again, changed_again = patcher.patch_manifest_text(patched)
assert not changed_again
assert patched_again == patched

EXISTING_BACKUP = BASE_MANIFEST.replace(
    '<application android:label="Salary Pro">',
    '<application android:allowBackup="true" android:label="Salary Pro">',
)
patched_existing, _ = patcher.patch_manifest_text(EXISTING_BACKUP)
assert 'android:allowBackup="false"' in patched_existing
assert 'android:allowBackup="true"' not in patched_existing

print("PASS Release manifest audit rejects Android 7, enabled Auto Backup and debuggable Release APKs.")
print("PASS the exported component allow-list and Firebase callback URI filters are exact.")
print("PASS Google Play Services, Firebase Messaging and ProfileInstaller permission guards are enforced.")
print("PASS unknown exported Android components are rejected.")
print("PASS manifest patch disables Auto Backup, preserves permissions and is idempotent.")
