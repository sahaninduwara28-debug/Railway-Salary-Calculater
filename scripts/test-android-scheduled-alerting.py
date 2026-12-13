#!/usr/bin/env python3
"""Regression tests for the scheduled-only FLAG_ONLY_ALERT_ONCE experiment."""
from pathlib import Path
import importlib.util
import json
import tempfile

ROOT = Path(__file__).resolve().parents[1]

spec = importlib.util.spec_from_file_location(
    "salary_pro_scheduled_alert_patch",
    ROOT / "scripts" / "patch-android-scheduled-alerting.py",
)
patch = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(patch)

with tempfile.TemporaryDirectory(prefix="salary-pro-scheduled-alerting-") as temp:
    root = Path(temp)
    metadata = root / patch.PACKAGE_RELATIVE
    source_path = root / patch.PLUGIN_RELATIVE
    metadata.parent.mkdir(parents=True)
    source_path.parent.mkdir(parents=True)
    metadata.write_text(json.dumps({"name": "@capacitor/local-notifications", "version": "7.0.7"}), encoding="utf-8")
    source_path.write_text(
        "public class LocalNotificationManager {\n"
        "  void buildNotification(LocalNotification localNotification) {\n"
        "    mBuilder.setOnlyAlertOnce(true);\n"
        "    if (localNotification.isScheduled()) {\n"
        "      triggerScheduledNotification(buildNotification, localNotification);\n"
        "    } else {\n"
        "      notificationManager.notify(localNotification.getId(), buildNotification);\n"
        "    }\n"
        "  }\n"
        "}\n",
        encoding="utf-8",
    )
    assert patch.patch_plugin(root) is True
    updated = source_path.read_text(encoding="utf-8")
    assert patch.patch_plugin(root) is False, "Patch must be idempotent."
    assert patch.NEW in updated
    assert patch.OLD not in updated
    assert "if (localNotification.isScheduled())" in updated
    assert "notificationManager.notify(localNotification.getId(), buildNotification);" in updated

# On a real CI install, validate the reviewed upstream source and the final patch target.
plugin_root = ROOT / "node_modules/@capacitor/local-notifications"
if plugin_root.exists():
    package = json.loads((plugin_root / "package.json").read_text(encoding="utf-8"))
    assert package["version"] == "7.0.7"
    manager_path = plugin_root / "android/src/main/java/com/capacitorjs/plugins/localnotifications/LocalNotificationManager.java"
    manager = manager_path.read_text(encoding="utf-8")
    if patch.OLD in manager:
        assert patch.patch_plugin(ROOT) is True, "The scheduled alert patch should apply before native sync."
        manager = manager_path.read_text(encoding="utf-8")
    assert patch.NEW in manager
    assert patch.OLD not in manager
    assert "if (localNotification.isScheduled())" in manager

html = (ROOT / "www/index.html").read_text(encoding="utf-8")
assert "async function saveNotificationSchedule(silent=false)" in html
reminder_schedule = html.split("async function saveNotificationSchedule(silent=false)", 1)[1].split("async function sendImmediateSoundTest()", 1)[0]
assert "const add=(id,title,body,date,allowWhileIdle=false)=>{if(date instanceof Date&&date>new Date())notifications.push({id,title,body,schedule:{at:date,allowWhileIdle},...soundOptions});};" in reminder_schedule
attendance_schedule = reminder_schedule.split("if(settings.attendance)", 1)[1].split("if(settings.salary)", 1)[0]
assert "nextClockTime(settings.attendanceTime,i),true)" in attendance_schedule, "Daily duty reminders must be allowed to fire during Android Doze."
assert "notification.schedule.saved" in reminder_schedule
assert "async function sendTestNotification()" in html
assert "schedule:{at:new Date(Date.now()+5000),allowWhileIdle:true}" in html
assert "async function sendImmediateSoundTest()" in html
immediate = html.split("async function sendImmediateSoundTest()", 1)[1].split("async function sendTestNotification()", 1)[0]
scheduled = html.split("async function sendTestNotification()", 1)[1].split("async function inspectSalaryProNotificationChannels()", 1)[0]
assert "deliveryPath:'immediate'" in immediate
assert "id:notificationId" in scheduled
assert "salaryProRememberNotificationTestId('scheduled',notificationId)" in scheduled
assert "requestedChannelId" in scheduled
print("PASS scheduled Local Notifications omit ONLY_ALERT_ONCE; immediate path remains unchanged")
print("PASS tested 7.0.7 source targeting, idempotency and scheduled/immediate path separation")
