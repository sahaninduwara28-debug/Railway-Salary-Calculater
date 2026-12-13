#!/usr/bin/env python3
"""Add read-only delivery diagnostics to Capacitor 7 Local Notifications."""
from pathlib import Path
import json
import re
import sys

PLUGIN_RELATIVE = Path(
    "node_modules/@capacitor/local-notifications/android/src/main/java/"
    "com/capacitorjs/plugins/localnotifications/LocalNotificationsPlugin.java"
)
PACKAGE_RELATIVE = Path("node_modules/@capacitor/local-notifications/package.json")
MARKER = 'jsNotif.put("channelId", postedChannelId);'
NEEDLE = '''            if (notification != null) {
                jsNotif.put("title", notification.extras.getCharSequence(Notification.EXTRA_TITLE));'''
INSERTION = '''            if (notification != null) {
                // Read-only diagnostics: compare the final Android-posted notification
                // with the immediate and AlarmManager-scheduled delivery paths.
                jsNotif.put("notificationDefaults", notification.defaults);
                jsNotif.put("notificationFlags", notification.flags);
                jsNotif.put(
                    "onlyAlertOnce",
                    (notification.flags & Notification.FLAG_ONLY_ALERT_ONCE) != 0
                );
                jsNotif.put("notificationSound", notification.sound == null ? "" : notification.sound.toString());

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    String postedChannelId = notification.getChannelId();
                    jsNotif.put("channelId", postedChannelId);
                    if (postedChannelId != null) {
                        android.app.NotificationChannel postedChannel =
                            notificationManager.getNotificationChannel(postedChannelId);
                        if (postedChannel != null) {
                            jsNotif.put("channelImportance", postedChannel.getImportance());
                            Uri channelSound = postedChannel.getSound();
                            jsNotif.put("channelSound", channelSound == null ? "" : channelSound.toString());
                            jsNotif.put("channelVibration", postedChannel.shouldVibrate());
                        }
                    }
                }

                jsNotif.put("title", notification.extras.getCharSequence(Notification.EXTRA_TITLE));'''

def patch_plugin(root: Path) -> bool:
    package_path = root / PACKAGE_RELATIVE
    plugin_path = root / PLUGIN_RELATIVE
    if not package_path.is_file():
        raise SystemExit(f"ERROR: Capacitor Local Notifications package metadata not found: {package_path}")
    if not plugin_path.is_file():
        raise SystemExit(f"ERROR: Capacitor Local Notifications Java source not found: {plugin_path}")

    metadata = json.loads(package_path.read_text(encoding="utf-8"))
    version = str(metadata.get("version", ""))
    if not re.fullmatch(r"7\\.0\\.7", version):
        raise SystemExit(
            f"ERROR: This diagnostic patch is reviewed for @capacitor/local-notifications 7.0.7, found {version!r}."
        )

    source = plugin_path.read_text(encoding="utf-8")
    if MARKER in source:
        return False
    if NEEDLE not in source:
        raise SystemExit("ERROR: Capacitor plugin source differs from the reviewed 7.0.7 structure; refusing to patch.")

    updated = source.replace(NEEDLE, INSERTION, 1)
    if updated == source:
        raise SystemExit("ERROR: Diagnostic patch did not change the plugin source.")
    plugin_path.write_text(updated, encoding="utf-8")
    return True

if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    changed = patch_plugin(root)
    print("Installed read-only notification delivery diagnostics." if changed else "Notification diagnostics already installed.")
