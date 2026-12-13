#!/usr/bin/env python3
"""Regression tests for read-only Android notification audio-state diagnostics."""
from pathlib import Path
import importlib.util
import json
import tempfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("salary_pro_notification_audio_state_patch", ROOT / "scripts" / "patch-android-notification-audio-state.py")
patch = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(patch)

with tempfile.TemporaryDirectory(prefix="salary-pro-notification-audio-state-") as temp:
    root = Path(temp)
    metadata = root / patch.PACKAGE_RELATIVE
    source = root / patch.PLUGIN_RELATIVE
    metadata.parent.mkdir(parents=True)
    source.parent.mkdir(parents=True)
    metadata.write_text(json.dumps({"name":"@capacitor/local-notifications","version":"7.0.7"}), encoding="utf-8")
    source.write_text(
        "package com.capacitorjs.plugins.localnotifications;\n"
        "import android.content.Intent;\nimport android.content.Context;\n"
        "import android.app.NotificationManager;\nimport android.os.Build;\n"
        "import com.getcapacitor.Plugin;\nimport com.getcapacitor.PluginCall;\n"
        "import com.getcapacitor.PluginMethod;\nimport com.getcapacitor.JSObject;\n"
        "public class LocalNotificationsPlugin extends Plugin {\n"
        "  public NotificationManager notificationManager;\n"
        "    @PluginMethod\n    public void createChannel(PluginCall call) { }\n}\n",
        encoding="utf-8",
    )
    assert patch.patch_plugin(root) is True
    updated = source.read_text(encoding="utf-8")
    assert patch.patch_plugin(root) is False
    for text in (
        "import android.media.AudioManager;",
        "getNotificationAudioState(PluginCall call)",
        "AudioManager.STREAM_NOTIFICATION",
        "getStreamVolume(AudioManager.STREAM_NOTIFICATION)",
        "getStreamMaxVolume(AudioManager.STREAM_NOTIFICATION)",
        "audioManager.isStreamMute(AudioManager.STREAM_NOTIFICATION)",
        "audioManager.getRingerMode()",
        "notificationManager.getCurrentInterruptionFilter()",
        "notificationManager.areNotificationsEnabled()",
        "notificationManager.isNotificationPolicyAccessGranted()",
        "call.resolve(result)",
    ):
        assert text in updated, text
    for forbidden in ("setStreamVolume(", "setRingerMode(", "setInterruptionFilter(", "setNotificationChannel("):
        assert forbidden not in updated, forbidden

plugin_root = ROOT / "node_modules/@capacitor/local-notifications"
if plugin_root.exists():
    package = json.loads((plugin_root / "package.json").read_text(encoding="utf-8"))
    assert package["version"] == "7.0.7"
    source = plugin_root / patch.PLUGIN_RELATIVE.relative_to("node_modules/@capacitor/local-notifications")
    content = source.read_text(encoding="utf-8")
    if patch.MARKER not in content:
        assert patch.patch_plugin(ROOT) is True
        content = source.read_text(encoding="utf-8")
    assert patch.MARKER in content
    assert "AudioManager.STREAM_NOTIFICATION" in content

print("PASS read-only probe reports notification volume, mute, ringer, DND and app-notification state.")
print("PASS probe does not change volume, ringer mode, DND or notification channels.")
print("PASS patch targets pinned Capacitor Local Notifications 7.0.7 and is idempotent.")
