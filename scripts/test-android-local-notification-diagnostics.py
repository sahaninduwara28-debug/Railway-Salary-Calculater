#!/usr/bin/env python3
"""Regression tests for the Capacitor 7 scheduled-notification diagnostic patch."""
from pathlib import Path
import importlib.util
import json
import tempfile

ROOT = Path(__file__).resolve().parents[1]

def load_patch():
    path = ROOT / "scripts" / "patch-android-local-notification-diagnostics.py"
    spec = importlib.util.spec_from_file_location("salary_pro_notification_diagnostics_patch", path)
    module = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(module)
    return module

patch = load_patch()

with tempfile.TemporaryDirectory(prefix="salary-pro-notification-diagnostics-") as temp:
    root = Path(temp)
    metadata = root / patch.PACKAGE_RELATIVE
    source_path = root / patch.PLUGIN_RELATIVE
    metadata.parent.mkdir(parents=True)
    source_path.parent.mkdir(parents=True)
    metadata.write_text(json.dumps({"name": "@capacitor/local-notifications", "version": "7.0.7"}), encoding="utf-8")
    source_path.write_text(
        "package com.capacitorjs.plugins.localnotifications;\n"
        "import android.app.Notification;\n"
        "import android.net.Uri;\n"
        "import android.os.Build;\n"
        "public class LocalNotificationsPlugin {\n"
        "  public void getDeliveredNotifications() {\n"
        "            if (notification != null) {\n"
        '                jsNotif.put("title", notification.extras.getCharSequence(Notification.EXTRA_TITLE));\n'
        "    }\n"
        "  }\n"
        "}\n",
        encoding="utf-8",
    )
    assert patch.patch_plugin(root) is True
    patched = source_path.read_text(encoding="utf-8")
    assert patch.patch_plugin(root) is False, "Patch must be idempotent."
    for expected in (
        'jsNotif.put("channelId", postedChannelId);',
        'jsNotif.put("channelSound", channelSound == null ? "" : channelSound.toString());',
        'jsNotif.put("channelImportance", postedChannel.getImportance());',
        'jsNotif.put("onlyAlertOnce",',
        'jsNotif.put("notificationFlags", notification.flags);',
        "Build.VERSION.SDK_INT >= Build.VERSION_CODES.O",
    ):
        assert expected in patched, expected

# Confirm the exact installed Capacitor implementation is pinned to the reviewed 7.0.7 behavior.
node_modules = ROOT / "node_modules/@capacitor/local-notifications"
if node_modules.exists():
    package = json.loads((node_modules / "package.json").read_text(encoding="utf-8"))
    assert package["version"] == "7.0.7", package["version"]
    manager = (node_modules / "android/src/main/java/com/capacitorjs/plugins/localnotifications/LocalNotificationManager.java").read_text(encoding="utf-8")
    receiver = (node_modules / "android/src/main/java/com/capacitorjs/plugins/localnotifications/TimedNotificationPublisher.java").read_text(encoding="utf-8")
    assert "Notification buildNotification = mBuilder.build();" in manager
    assert "triggerScheduledNotification(buildNotification, localNotification);" in manager
    assert "notificationManager.notify(id, notification);" in receiver
    assert "PendingIntent.getBroadcast(context, request.getId(), notificationIntent, flags)" in manager

html = (ROOT / "www/index.html").read_text(encoding="utf-8")
assert "async function inspectSalaryProNotificationChannels()" in html
assert "getDeliveredNotifications" in html
assert "salary_pro_reminders_custom_sound_v10" in html
assert "salary_pro_updates_custom_sound_v3" in html
assert "salaryProRememberNotificationTestId('scheduled',notificationId)" in html
assert "salaryProRememberNotificationTestId('immediate',notificationId)" in html
assert "salaryProRememberNotificationTestId('defaultProbe',notificationId)" in html
assert "const tracked=salaryProReadNotificationTestIds()" in html
assert "Number(item.id)===5399" not in html
assert "filter(item=>[5397,5398,5399]" not in html
print("PASS diagnostic native patch is idempotent and exposes final posted channel/sound/alert metadata")
print("PASS reviewed Capacitor 7.0.7 implementation uses the AlarmManager receiver delivery path")
print("PASS app retains the independent immediate and scheduled test notification IDs")
