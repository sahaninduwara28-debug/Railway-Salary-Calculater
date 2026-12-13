#!/usr/bin/env python3
"""Regression tests for Android notification audio diagnostics and direct sound preview."""
from pathlib import Path
import importlib.util
import json
import tempfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "salary_pro_notification_audio_probe_patch",
    ROOT / "scripts" / "patch-android-notification-audio-state.py",
)
patch = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(patch)

with tempfile.TemporaryDirectory(prefix="salary-pro-notification-audio-probe-") as temp:
    root = Path(temp)
    metadata = root / patch.PACKAGE_RELATIVE
    source = root / patch.PLUGIN_RELATIVE
    metadata.parent.mkdir(parents=True)
    source.parent.mkdir(parents=True)
    metadata.write_text(json.dumps({"name":"@capacitor/local-notifications","version":"7.0.7"}), encoding="utf-8")
    source.write_text(
        "package com.capacitorjs.plugins.localnotifications;\n"
        "import android.content.Intent;\n"
        "import android.content.Context;\n"
        "import android.app.NotificationManager;\n"
        "import android.os.Build;\n"
        "import com.getcapacitor.Plugin;\n"
        "import com.getcapacitor.PluginCall;\n"
        "import com.getcapacitor.PluginMethod;\n"
        "import com.getcapacitor.JSObject;\n"
        "public class LocalNotificationsPlugin extends Plugin {\n"
        "  public NotificationManager notificationManager;\n"
        "    @PluginMethod\n"
        "    public void createChannel(PluginCall call) { }\n"
        "}\n",
        encoding="utf-8",
    )
    assert patch.patch_plugin(root) is True
    updated = source.read_text(encoding="utf-8")
    assert patch.patch_plugin(root) is False, "Patch must be idempotent."
    assert patch.AUDIO_MARKER in updated
    assert patch.PREVIEW_MARKER in updated
    for text in (
        "import android.media.AudioManager;",
        "import android.media.AudioAttributes;",
        "import android.media.MediaPlayer;",
        "import android.app.NotificationChannel;",
        "import android.content.res.AssetFileDescriptor;",
        "channel.hasUserSetImportance()",
        "channel.hasUserSetSound()",
        "channel.getAudioAttributes()",
        "channelSoundResourceReadable",
        "playSalaryProNotificationSoundPreview(PluginCall call)",
        "MediaPlayer.create(getContext(), soundResourceId, attributes, 0)",
        "AudioAttributes.USAGE_NOTIFICATION",
        "AudioManager.STREAM_NOTIFICATION",
        "NotificationManager.INTERRUPTION_FILTER_ALL",
        "notificationManager.isNotificationPolicyAccessGranted()",
        "if (notificationPolicyAccessGranted)",
        "result.put(\"dndStatusKnown\", dndStatusKnown)",
        "result.put(\"dndActive\", dndActive)",
    ):
        assert text in updated, text
    for forbidden in (
        "setStreamVolume(",
        "setRingerMode(",
        "setInterruptionFilter(",
        "setNotificationChannel(",
        "setBypassDnd(",
    ):
        assert forbidden not in updated, forbidden

plugin_root = ROOT / "node_modules/@capacitor/local-notifications"
if plugin_root.exists():
    package = json.loads((plugin_root / "package.json").read_text(encoding="utf-8"))
    assert package["version"] == "7.0.7"
    source = plugin_root / patch.PLUGIN_RELATIVE.relative_to("node_modules/@capacitor/local-notifications")
    content = source.read_text(encoding="utf-8")
    if patch.PREVIEW_MARKER not in content:
        patch.patch_plugin(ROOT)
        content = source.read_text(encoding="utf-8")
    assert patch.PREVIEW_MARKER in content
    assert patch.AUDIO_MARKER in content

html = (ROOT / "www" / "index.html").read_text(encoding="utf-8")
assert "async function playSalaryProNotificationSoundPreview()" in html
assert "plugin.playSalaryProNotificationSoundPreview()" in html
assert "channelUserSetSound" in html
assert "channelSoundResourceReadable" in html
assert "Play Chime Direct (Diagnostic)" in html
print("PASS read-only channel metadata includes user-set sound, audio attributes and sound-resource readability.")
print("PASS direct sound preview uses USAGE_NOTIFICATION and respects notification volume, ringer and DND.")
print("PASS patch targets Capacitor Local Notifications 7.0.7 and does not mutate Android sound controls.")
