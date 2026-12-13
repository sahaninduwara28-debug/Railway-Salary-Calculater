#!/usr/bin/env python3
"""Regression tests for Salary Pro's generated native Android updater and notification sound."""
from pathlib import Path
import importlib.util
import tempfile
import wave

ROOT = Path(__file__).resolve().parents[1]

def load_script(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / path)
    module = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(module)
    return module

updater = load_script("salary_pro_updater_patch", "patch-android-updater.py")
sound = load_script("salary_pro_notification_sound", "prepare-android-notification-sound.py")

with tempfile.TemporaryDirectory(prefix="salary-pro-updater-test-") as temp:
    root = Path(temp)
    java = root / "android/app/src/main/java/lk/salarypro/ultimate/MainActivity.java"
    manifest = root / "android/app/src/main/AndroidManifest.xml"
    java.parent.mkdir(parents=True)
    manifest.parent.mkdir(parents=True, exist_ok=True)
    java.write_text(
        "package lk.salarypro.ultimate;\n\n"
        "import com.getcapacitor.BridgeActivity;\n\n"
        "public class MainActivity extends BridgeActivity {\n"
        "    @Override public void onCreate(android.os.Bundle savedInstanceState) {\n"
        "        super.onCreate(savedInstanceState);\n"
        "    }\n"
        "    private void keepSalaryProSecurity() { }\n"
        "}\n",
        encoding="utf-8",
    )
    manifest.write_text(
        '<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '  <application android:label="Salary Pro">\n'
        '  </application>\n'
        '</manifest>\n',
        encoding="utf-8",
    )
    first = updater.patch_project(root)
    second = updater.patch_project(root)
    main = java.read_text(encoding="utf-8")
    plugin = java.parent / "SalaryProUpdaterPlugin.java"
    manifest_text = manifest.read_text(encoding="utf-8")

    assert first == (True, True), first
    assert second == (False, False), second
    assert plugin.is_file(), "Native SalaryProUpdater plugin source was not generated."
    assert "registerPlugin(SalaryProUpdaterPlugin.class);" in main
    assert main.count("registerPlugin(SalaryProUpdaterPlugin.class);") == 1
    assert main.count("super.onCreate(savedInstanceState);") == 1
    assert "keepSalaryProSecurity()" in main, "Existing MainActivity methods must be preserved."
    assert "android.permission.REQUEST_INSTALL_PACKAGES" in manifest_text
    java_text = plugin.read_text(encoding="utf-8")
    assert "Context.RECEIVER_NOT_EXPORTED" not in java_text, "DownloadManager completion broadcasts must not be blocked by a non-exported dynamic receiver."
    assert java_text.count("getContext().registerReceiver(downloadReceiver, filter, Context.RECEIVER_EXPORTED)") == 1
    complete_method = java_text.split("private void handleDownloadComplete(long downloadId)", 1)[1].split("private String calculateSha256", 1)[0]
    assert "launchPackageInstaller(" not in complete_method, "The Android installer must open only after the user taps Continue Installation."
    for required in (
        "canRequestPackageInstalls()",
        "DownloadManager",
        "MessageDigest.getInstance(\"SHA-256\")",
        "verifiedDownloadId",
        "verifiedSha256",
        "verifiedVersion",
        "application/vnd.android.package-archive",
        "ACTION_MANAGE_UNKNOWN_APP_SOURCES",
        "release-assets.githubusercontent.com",
        "Context.RECEIVER_EXPORTED",
        "downloadStatus != DownloadManager.STATUS_SUCCESSFUL",
        "downloadStatus != DownloadManager.STATUS_FAILED",
        "Do not launch an Activity from a background BroadcastReceiver.",
        "notifyListeners(\"updateDownloadVerified\"",
    ):
        assert required in java_text, f"Updater source missing: {required}"


# Verify Android local reminders migrate to a new system-default V9 channel.
html = (ROOT / "www" / "index.html").read_text(encoding="utf-8")
assert "const SALARY_PRO_NOTIFICATION_CHANNEL_ID='salary_pro_reminders_custom_sound_v10';" in html
assert "function salaryProNotificationSoundOptions(){return isNativeSalaryProAndroid()?{channelId:SALARY_PRO_NOTIFICATION_CHANNEL_ID}" in html
channel_setup = html.split("async function ensureSalaryProNotificationChannel(plugin)", 1)[1].split("\nasync function ensureSalaryProDefaultSoundProbeChannel", 1)[0]
assert "id:SALARY_PRO_NOTIFICATION_CHANNEL_ID" in channel_setup
assert "messaging.createChannel(channel)" not in channel_setup, "Firebase Messaging must not create the Local Notifications reminder channel."
assert "await plugin.createChannel(channel)" in channel_setup, "LocalNotifications must register the reminder channel before posting."
assert "importance:4" in channel_setup
assert "id:SALARY_PRO_NOTIFICATION_CHANNEL_ID" in channel_setup
assert "sound:SALARY_PRO_NOTIFICATION_SOUND+'.wav'" in channel_setup, "The primary reminder channel must use bundled custom sound."
reminder_schedule = html.split("async function saveNotificationSchedule(silent=false)", 1)[1].split("\nasync function sendTestNotification()", 1)[0]
assert "await ensureSalaryProNotificationChannel(plugin)" in reminder_schedule
assert "const soundOptions=salaryProNotificationSoundOptions()" in reminder_schedule
assert "...soundOptions" in reminder_schedule
assert "notificationChannelId:SALARY_PRO_NOTIFICATION_CHANNEL_ID" in reminder_schedule
startup_refresh = html.split("async function refreshNotificationScheduleOnStartup()", 1)[1].split("\nconst GOOGLE_WEB_CLIENT_ID", 1)[0]
assert "saved.notificationChannelId!==SALARY_PRO_NOTIFICATION_CHANNEL_ID" in startup_refresh, "Existing V6 reminders must migrate to the new V9 channel."
test_notification = html.split("async function sendTestNotification()", 1)[1].split("\nasync function inspectSalaryProNotificationChannels()", 1)[0]
assert "await ensureSalaryProNotificationChannel(plugin)" in test_notification
assert "...salaryProNotificationSoundOptions()" in test_notification

assert "schedule:{at:new Date(Date.now()+5000),allowWhileIdle:true}" in test_notification
assert "requestedChannelId" in test_notification and "queuedChannelId" in test_notification

# Sally-created reminders must share the same system-default local reminder channel.
sally_reminder = html.split("function sallyConfirmAction()", 1)[1].split("\nfunction sallyNavigate", 1)[0]
immediate_test = html.split("async function sendImmediateSoundTest(){", 1)[1].split("\nasync function sendTestNotification(){", 1)[0]
assert "await ensureSalaryProNotificationChannel(plugin)" in immediate_test
assert "id:notificationId" in immediate_test
assert "salaryProRememberNotificationTestId('immediate',notificationId)" in immediate_test
assert "...salaryProNotificationSoundOptions()" in immediate_test
assert "schedule:{" not in immediate_test and "schedule:{at:" not in immediate_test, "Immediate sound test must not include a scheduled-notification object."
assert "deliveryPath:'immediate'" in immediate_test
sally_migration = html.split("async function refreshSallyReminderSoundChannel(){", 1)[1].split("\nasync function refreshNotificationScheduleOnStartup()", 1)[0]
assert "version='10'" in sally_migration, "Sally reminders must migrate to the V10 custom-sound channel."

assert "await ensureSalaryProNotificationChannel(plugin)" in sally_reminder
assert "...salaryProNotificationSoundOptions()" in sally_reminder

# Scheduled attendance, payday, OT and weekly reminders all use the shared channel.
assert reminder_schedule.count("...soundOptions") >= 1
assert "settings.attendance" in reminder_schedule
assert "const add=(id,title,body,date,allowWhileIdle=false)=>" in reminder_schedule
assert "nextClockTime(settings.attendanceTime,i),true)" in reminder_schedule, "Daily duty reminders must use allowWhileIdle=true."
assert "attendanceAllowWhileIdle:settings.attendance===true" in reminder_schedule
assert "settings.salary" in reminder_schedule
assert "settings.ot" in reminder_schedule
assert "settings.weekly" in reminder_schedule

# Local notification permission must never be inferred from Firebase Messaging permission.
permission = html.split("async function requestSalaryProNotificationPermission()", 1)[1].split("\nfunction nextLocalDate", 1)[0]
assert "pushGranted" not in permission
assert "p.display==='granted'" in permission
assert "ensureSalaryProUpdatePushSubscription(false)" in permission

# The FCM update channel is independent and registered for both background and foreground delivery.
updates = html.split("async function ensureSalaryProUpdateNotificationChannel(messaging)", 1)[1].split("\nfunction bindSalaryProReleaseNotificationListeners", 1)[0]
assert "messaging.createChannel(channel)" in updates
assert "local.createChannel(channel)" in updates
assert "salary_pro_updates_custom_sound_v3" in html
update_channel = html.split("async function ensureSalaryProUpdateNotificationChannel(messaging)", 1)[1].split("\nfunction bindSalaryProReleaseNotificationListeners", 1)[0]
assert "id:SALARY_PRO_UPDATE_NOTIFICATION_CHANNEL_ID" in update_channel
assert "sound:SALARY_PRO_NOTIFICATION_SOUND+'.wav'" in update_channel, "FCM update channel must use bundled custom sound."

assert "updateChannelFound" in html

sound_path = sound.generate_sound(Path(tempfile.mkdtemp(prefix="salary-pro-sound-test-")))
with wave.open(str(sound_path), "rb") as audio:
    assert audio.getnchannels() == 1
    assert audio.getsampwidth() == 2
    assert audio.getframerate() == 44100
    assert 0.45 <= audio.getnframes() / audio.getframerate() <= 0.75
    frames = audio.readframes(audio.getnframes())
    assert any(frames), "Generated notification sound must not be silent."

print("PASS native updater patch is idempotent and preserves MainActivity code")
print("PASS updater requires trusted GitHub URLs, SHA-256 verification and Android install consent")
print("PASS original two-tone Android notification audio is generated and non-silent")
