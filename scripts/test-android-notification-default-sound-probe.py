#!/usr/bin/env python3
"""Regression tests for the isolated Android default-notification-sound probe."""
from pathlib import Path
import importlib.util
import json
import tempfile

ROOT = Path(__file__).resolve().parents[1]

spec = importlib.util.spec_from_file_location(
    "salary_pro_default_sound_probe_patch",
    ROOT / "scripts" / "patch-android-notification-default-sound-probe.py",
)
patch = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(patch)

with tempfile.TemporaryDirectory(prefix="salary-pro-default-sound-probe-") as temp:
    root = Path(temp)
    metadata = root / patch.PACKAGE_RELATIVE
    source_path = root / patch.PLUGIN_RELATIVE
    metadata.parent.mkdir(parents=True)
    source_path.parent.mkdir(parents=True)
    metadata.write_text(json.dumps({"name": "@capacitor/local-notifications", "version": "7.0.7"}), encoding="utf-8")
    source_path.write_text(
        "package com.capacitorjs.plugins.localnotifications;\n"
        "import android.content.ContentResolver;\n"
        "import android.graphics.Color;\n"
        "import android.media.AudioAttributes;\n"
        "import android.net.Uri;\n"
        "public class NotificationChannelManager {\n"
        "  void createChannel() {\n"
        + patch.OLD + "\n"
        "  }\n"
        "}\n",
        encoding="utf-8",
    )
    assert patch.patch_plugin(root) is True
    updated = source_path.read_text(encoding="utf-8")
    assert patch.patch_plugin(root) is False, "Patch must be idempotent."
    assert patch.SENTINEL in updated
    assert "Settings.System.DEFAULT_NOTIFICATION_URI" in updated
    assert updated.count("setUsage(AudioAttributes.USAGE_NOTIFICATION)") == 2
    assert patch.OLD not in updated
    assert patch.IMPORT in updated

# On CI, patch the actual pinned Capacitor source before the later cap sync step.
plugin_root = ROOT / "node_modules/@capacitor/local-notifications"
if plugin_root.exists():
    package = json.loads((plugin_root / "package.json").read_text(encoding="utf-8"))
    assert package["version"] == "7.0.7"
    manager_path = plugin_root / "android/src/main/java/com/capacitorjs/plugins/localnotifications/NotificationChannelManager.java"
    if patch.SENTINEL not in manager_path.read_text(encoding="utf-8"):
        assert patch.patch_plugin(ROOT) is True
    manager = manager_path.read_text(encoding="utf-8")
    assert "Settings.System.DEFAULT_NOTIFICATION_URI" in manager

html = (ROOT / "www/index.html").read_text(encoding="utf-8")
assert "async function ensureSalaryProDefaultSoundProbeChannel(plugin)" in html
assert "salary_pro_android_default_sound_probe_v1" in html
assert "const SALARY_PRO_NOTIFICATION_CHANNEL_ID='salary_pro_reminders_custom_sound_v10';" in html
primary_channel = html.split("async function ensureSalaryProNotificationChannel(plugin)", 1)[1].split("\nasync function ensureSalaryProDefaultSoundProbeChannel", 1)[0]
assert "id:SALARY_PRO_NOTIFICATION_CHANNEL_ID" in primary_channel
assert "sound:SALARY_PRO_NOTIFICATION_SOUND+'.wav'" in primary_channel, "Primary local reminders must use bundled custom sound."
assert "const SALARY_PRO_UPDATE_NOTIFICATION_CHANNEL_ID='salary_pro_updates_custom_sound_v3';" in html

assert "sound:'__salarypro_android_default_notification_sound__'" in html
assert "async function sendDefaultSoundTestNotification()" in html
assert "id:notificationId" in html
assert "salaryProRememberNotificationTestId('defaultProbe',notificationId)" in html
assert "Test Android Default Sound (Scheduled)" in html
assert "schedule:{at:new Date(Date.now()+5000),allowWhileIdle:true}" in html
assert "getDeliveredNotifications" in html
print("PASS Android default-sound control channel patch is idempotent and 7.0.7 scoped")
print("PASS A/B UI retains a separate system-default diagnostic channel while primary reminders use bundled custom sound")
print("PASS existing custom-sound and immediate notification code paths remain present")
