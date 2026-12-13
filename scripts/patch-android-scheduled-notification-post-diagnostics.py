#!/usr/bin/env python3
"""Persist read-only diagnostics from the actual AlarmManager notification post."""
from pathlib import Path
import json
import re

PLUGIN_PACKAGE = Path("node_modules/@capacitor/local-notifications/package.json")
TIMED_PUBLISHER = Path("node_modules/@capacitor/local-notifications/android/src/main/java/com/capacitorjs/plugins/localnotifications/TimedNotificationPublisher.java")
PLUGIN_JAVA = Path("node_modules/@capacitor/local-notifications/android/src/main/java/com/capacitorjs/plugins/localnotifications/LocalNotificationsPlugin.java")
TIMED_MARKER = "recordScheduledPostDiagnostics(context, id, notification, notificationManager);"
PLUGIN_MARKER = "public void getLastScheduledNotificationPostDiagnostics(PluginCall call)"
NOTIFY_LINE = "        notificationManager.notify(id, notification);"
PLUGIN_ANCHOR = """    @PluginMethod
    public void removeDeliveredNotifications(PluginCall call) {"""

TIMED_IMPORTS = {
    "import android.app.NotificationChannel;": "import android.app.NotificationManager;\n",
    "import android.media.AudioAttributes;": "import android.content.Intent;\n",
    "import org.json.JSONObject;": "import java.util.Date;\n",
}
TIMED_METHOD = """    /**
     * Persist the actual notification/channel state at the AlarmManager delivery point.
     * This is metadata only; it does not change notification behavior.
     */
    private void recordScheduledPostDiagnostics(
        Context context,
        int id,
        Notification notification,
        NotificationManager notificationManager
    ) {
        try {
            JSONObject record = new JSONObject();
            record.put("notificationId", id);
            record.put("postedAt", System.currentTimeMillis());
            record.put("deliveryPath", "TimedNotificationPublisher");
            record.put("title", notification.extras == null ? "" :
                String.valueOf(notification.extras.getCharSequence(Notification.EXTRA_TITLE)));
            record.put("notificationSoundUri", notification.sound == null ? "" : notification.sound.toString());
            record.put("notificationDefaults", notification.defaults);
            record.put("notificationFlags", notification.flags);
            record.put("onlyAlertOnce", (notification.flags & Notification.FLAG_ONLY_ALERT_ONCE) != 0);
            record.put("notificationPriority", notification.priority);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                String channelId = notification.getChannelId();
                record.put("channelId", channelId == null ? "" : channelId);
                NotificationChannel channel = channelId == null ? null : notificationManager.getNotificationChannel(channelId);
                record.put("channelFound", channel != null);
                if (channel != null) {
                    record.put("channelImportance", channel.getImportance());
                    record.put("channelSoundUri", channel.getSound() == null ? "" : channel.getSound().toString());
                    record.put("channelVibration", channel.shouldVibrate());
                    AudioAttributes attributes = channel.getAudioAttributes();
                    if (attributes != null) {
                        record.put("channelAudioUsage", attributes.getUsage());
                        record.put("channelAudioContentType", attributes.getContentType());
                        record.put("channelAudioFlags", attributes.getFlags());
                    }
                }
            } else {
                record.put("channelId", "");
                record.put("channelFound", false);
            }

            context.getSharedPreferences("salary_pro_scheduled_post_diagnostics", Context.MODE_PRIVATE)
                .edit()
                .putString("last_post", record.toString())
                .apply();
        } catch (Exception error) {
            Logger.error(Logger.tags("LN"), "Could not persist scheduled notification post diagnostics", error);
        }
    }

"""

PLUGIN_METHOD = """    /**
     * Return the most recent actual AlarmManager notification post metadata.
     * Contains no salary, attendance, or authentication data.
     */
    @PluginMethod
    public void getLastScheduledNotificationPostDiagnostics(PluginCall call) {
        String stored = getContext()
            .getSharedPreferences("salary_pro_scheduled_post_diagnostics", Context.MODE_PRIVATE)
            .getString("last_post", null);
        if (stored == null) {
            call.resolve(new JSObject());
            return;
        }
        try {
            call.resolve(new JSObject(stored));
        } catch (JSONException error) {
            call.reject("Stored scheduled notification diagnostics are invalid.", error);
        }
    }

"""

def patch_timed_publisher(root: Path) -> bool:
    path = root / TIMED_PUBLISHER
    if not path.is_file():
        raise SystemExit("ERROR: Capacitor 7.0.7 TimedNotificationPublisher.java was not found.")
    source = path.read_text(encoding="utf-8")
    if TIMED_MARKER in source:
        return False
    if source.count(NOTIFY_LINE) != 1:
        raise SystemExit("ERROR: TimedNotificationPublisher notify() source differs from the reviewed 7.0.7 file; refusing to patch.")

    for import_line, anchor in TIMED_IMPORTS.items():
        if import_line not in source:
            if anchor not in source:
                raise SystemExit(f"ERROR: Could not locate Java import anchor for {import_line}")
            source = source.replace(anchor, anchor + import_line, 1)

    source = source.replace(NOTIFY_LINE, NOTIFY_LINE + "\n" + TIMED_MARKER, 1)
    method_anchor = "    @SuppressWarnings(\"deprecation\")\n    private Notification getParcelableExtraLegacy"
    if method_anchor not in source:
        raise SystemExit("ERROR: Could not locate TimedNotificationPublisher helper insertion point.")
    source = source.replace(method_anchor, TIMED_METHOD + method_anchor, 1)
    path.write_text(source, encoding="utf-8")
    return True

def patch_plugin_bridge(root: Path) -> bool:
    path = root / PLUGIN_JAVA
    if not path.is_file():
        raise SystemExit("ERROR: Capacitor 7.0.7 LocalNotificationsPlugin.java was not found.")
    source = path.read_text(encoding="utf-8")
    if PLUGIN_MARKER in source:
        return False
    if source.count(PLUGIN_ANCHOR) != 1:
        raise SystemExit("ERROR: LocalNotificationsPlugin.java differs from the reviewed 7.0.7 source; refusing to patch.")
    source = source.replace(PLUGIN_ANCHOR, PLUGIN_METHOD + PLUGIN_ANCHOR, 1)
    path.write_text(source, encoding="utf-8")
    return True

def patch_plugin(root: Path) -> bool:
    metadata_path = root / PLUGIN_PACKAGE
    if not metadata_path.is_file():
        raise SystemExit("ERROR: Capacitor Local Notifications package metadata was not found.")
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    version = str(metadata.get("version", ""))
    if not re.fullmatch(r"7\.0\.7", version):
        raise SystemExit(f"ERROR: Scheduled-post diagnostics are reviewed for plugin 7.0.7 only; found {version!r}.")
    timed_changed = patch_timed_publisher(root)
    bridge_changed = patch_plugin_bridge(root)
    return timed_changed or bridge_changed

if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    changed = patch_plugin(root)
    print("Installed persistent AlarmManager notification-post diagnostics." if changed else "Scheduled notification-post diagnostics already installed.")
