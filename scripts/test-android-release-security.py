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
    <activity android:name=".MainActivity" android:exported="true">
      <intent-filter><action android:name="android.intent.action.MAIN" /></intent-filter>
    </activity>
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
assert len(result["exported_components"]) == 1

expect_rejected(SAFE_MANIFEST.replace('minSdkVersion="26"', 'minSdkVersion="24"'), "minSdkVersion")
expect_rejected(SAFE_MANIFEST.replace('allowBackup="false"', 'allowBackup="true"'), "allowBackup")
expect_rejected(SAFE_MANIFEST.replace('debuggable="false"', 'debuggable="true"'), "debuggable")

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
print("PASS manifest patch disables Auto Backup, preserves permissions and is idempotent.")
