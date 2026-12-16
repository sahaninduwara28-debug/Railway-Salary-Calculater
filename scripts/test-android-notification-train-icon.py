#!/usr/bin/env python3
"""Offline regression tests for Salary Pro's railway notification status icon."""
from __future__ import annotations
import importlib.util
import json
from pathlib import Path
import tempfile

ROOT = Path(__file__).resolve().parents[1]
ICON_NAME = "ic_stat_salarypro_train"
SPEC = importlib.util.spec_from_file_location(
    "salary_pro_train_notification_icon",
    ROOT / "scripts" / "prepare-android-notification-icon.py",
)
assert SPEC and SPEC.loader
module = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(module)

with tempfile.TemporaryDirectory(prefix="salary-pro-train-notification-icon-") as temp:
    root = Path(temp)
    manifest = root / "android/app/src/main/AndroidManifest.xml"
    manifest.parent.mkdir(parents=True)
    manifest.write_text(
        '<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <application android:label="Salary Pro">\n'
        '    </application>\n'
        '</manifest>\n',
        encoding="utf-8",
    )
    assert module.prepare_project(root) == (True, True)
    icon = root / f"android/app/src/main/res/drawable/{ICON_NAME}.xml"
    assert icon.is_file()
    vector = icon.read_text(encoding="utf-8")
    assert 'android:fillColor="#FFFFFFFF"' in vector
    assert 'android:fillType="evenOdd"' in vector
    assert 'android:viewportWidth="24"' in vector
    patched_manifest = manifest.read_text(encoding="utf-8")
    assert patched_manifest.count(module.FCM_META_NAME) == 1
    assert f'android:resource="@drawable/{ICON_NAME}"' in patched_manifest
    assert module.prepare_project(root) == (False, False), "Icon and manifest preparation must be idempotent."

config = json.loads((ROOT / "capacitor.config.json").read_text(encoding="utf-8"))
assert config["plugins"]["LocalNotifications"]["smallIcon"] == ICON_NAME

sender_spec = importlib.util.spec_from_file_location(
    "salary_pro_release_push_sender",
    ROOT / "scripts" / "send-release-update-notification.py",
)
assert sender_spec and sender_spec.loader
sender = importlib.util.module_from_spec(sender_spec)
sender_spec.loader.exec_module(sender)
message = sender.build_message(
    "v3.6.49",
    "https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/releases/tag/v3.6.49",
)
assert message["android"]["notification"]["icon"] == ICON_NAME

workflow = (ROOT / ".github/workflows/android-apk.yml").read_text(encoding="utf-8")
assert "python3 scripts/test-android-notification-train-icon.py" in workflow
assert "python3 scripts/prepare-android-notification-icon.py" in workflow
sync_position = workflow.index("run: npx cap sync android")
icon_position = workflow.index("python3 scripts/prepare-android-notification-icon.py")
assert sync_position < icon_position < workflow.index("name: Build APK")

print("PASS local notifications use the custom railway small icon resource")
print("PASS background Firebase notifications use the same default and explicit icon")
print("PASS Android icon generation and manifest updates are idempotent")
