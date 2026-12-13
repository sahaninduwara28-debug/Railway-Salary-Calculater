#!/usr/bin/env python3
"""Regression tests for actual scheduled notification post telemetry."""
from pathlib import Path
import importlib.util
import json
import tempfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "salary_pro_scheduled_post_diagnostics_patch",
    ROOT / "scripts" / "patch-android-scheduled-notification-post-diagnostics.py",
)
patch = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(patch)

with tempfile.TemporaryDirectory(prefix="salary-pro-scheduled-post-diag-") as temp:
    root = Path(temp)
    metadata = root / patch.PLUGIN_PACKAGE
    timed = root / patch.TIMED_PUBLISHER
    plugin = root / patch.PLUGIN_JAVA
    metadata.parent.mkdir(parents=True)
    timed.parent.mkdir(parents=True)
    plugin.parent.mkdir(parents=True, exist_ok=True)
    metadata.write_text(json.dumps({"name":"@capacitor/local-notifications","version":"7.0.7"}), encoding="utf-8")
    timed.write_text(
        "package com.capacitorjs.plugins.localnotifications;\n"
        "import android.app.Notification;\n"
        "import android.app.NotificationManager;\n"
        "import android.content.Context;\n"
        "import android.content.Intent;\n"
        "import android.os.Build;\n"
        "import com.getcapacitor.Logger;\n"
        "import java.util.Date;\n"
        "public class TimedNotificationPublisher {\n"
        "    void onReceive(Context context, Intent intent) {\n"
        "        int id = 1; Notification notification = new Notification();\n"
        "        NotificationManager notificationManager = null;\n"
        "        notificationManager.notify(id, notification);\n"
        "    }\n"
        "    @SuppressWarnings(\"deprecation\")\n"
        "    private Notification getParcelableExtraLegacy(Intent intent, String string) { return null; }\n"
        "}\n",
        encoding="utf-8",
    )
    plugin.write_text(
        "package com.capacitorjs.plugins.localnotifications;\n"
        "import android.content.Context;\n"
        "import com.getcapacitor.Plugin;\n"
        "import com.getcapacitor.PluginCall;\n"
        "import com.getcapacitor.JSObject;\n"
        "import org.json.JSONException;\n"
        "public class LocalNotificationsPlugin extends Plugin {\n"
        "    @PluginMethod\n"
        "    public void removeDeliveredNotifications(PluginCall call) { }\n"
        "}\n",
        encoding="utf-8",
    )
    assert patch.patch_plugin(root) is True
    timed_text = timed.read_text(encoding="utf-8")
    plugin_text = plugin.read_text(encoding="utf-8")
    assert patch.patch_plugin(root) is False, "Patch must be idempotent."
    for required in (
        "recordScheduledPostDiagnostics(context, id, notification, notificationManager)",
        "TimedNotificationPublisher",
        "notification.getChannelId()",
        "notification.sound",
        "Notification.FLAG_ONLY_ALERT_ONCE",
        "channel.getImportance()",
        "channel.getSound()",
        "attributes.getUsage()",
        'putString("last_post", record.toString())',
    ):
        assert required in timed_text, required
    for required in (
        "getLastScheduledNotificationPostDiagnostics(PluginCall call)",
        "salary_pro_scheduled_post_diagnostics",
        'getString("last_post", null)',
        "call.resolve(new JSObject(stored))",
    ):
        assert required in plugin_text, required

    for forbidden in ("setSound(", "setDefaults(", "setOnlyAlertOnce(", "setChannelId("):
        assert forbidden not in timed_text, forbidden

plugin_root = ROOT / "node_modules/@capacitor/local-notifications"
if plugin_root.exists():
    meta = json.loads((plugin_root / "package.json").read_text(encoding="utf-8"))
    assert meta["version"] == "7.0.7"
    timed = (plugin_root / patch.TIMED_PUBLISHER.relative_to("node_modules/@capacitor/local-notifications")).read_text(encoding="utf-8")
    plugin = (plugin_root / patch.PLUGIN_JAVA.relative_to("node_modules/@capacitor/local-notifications")).read_text(encoding="utf-8")
    assert patch.NOTIFY_LINE in timed
    assert patch.PLUGIN_ANCHOR in plugin

html = (ROOT / "www" / "index.html").read_text(encoding="utf-8")
assert "plugin.getLastScheduledNotificationPostDiagnostics()" in html
assert "Actual AlarmManager post diagnostics:" in html
assert "nativeScheduledPost?.notificationId" in html
print("PASS scheduled publisher persists the actual posted channel/sound/defaults/flags metadata.")
print("PASS Local Notifications bridge returns only technical post metadata.")
print("PASS instrumentation does not modify notification sound, channel or alert behavior.")
