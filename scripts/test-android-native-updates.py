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

sound_path = sound.generate_sound(Path(tempfile.mkdtemp(prefix="salary-pro-sound-test-")))
with wave.open(str(sound_path), "rb") as audio:
    assert audio.getnchannels() == 1
    assert audio.getsampwidth() == 2
    assert audio.getframerate() == 44100
    assert 0.45 <= audio.getnframes() / audio.getframerate() <= 0.75
    frames = audio.readframes(audio.getnframes())
    assert any(frames), "Generated notification sound must not be silent."

# The Local Notifications permission flow must remain independent of FCM.
html = (ROOT / "www" / "index.html").read_text(encoding="utf-8")
permission_start = html.index("async function requestSalaryProNotificationPermission(){")
permission_end = html.index("function nextLocalDate(", permission_start)
permission_flow = html[permission_start:permission_end]
assert "SalaryProFirebaseMessaging" not in permission_flow
assert "pushGranted" not in permission_flow
assert "ensureSalaryProUpdatePushSubscription" not in permission_flow
assert "queueSalaryProUpdatePushSubscription('local_notification_permission')" in permission_flow
assert "return granted;" in permission_flow
queue_start = html.index("function queueSalaryProUpdatePushSubscription(operation){")
queue_end = html.index("async function requestSalaryProNotificationPermission(){", queue_start)
queue_flow = html[queue_start:queue_end]
assert "Promise.resolve().then(()=>ensureSalaryProUpdatePushSubscription(false))" in queue_flow
assert "recordError('app.update.push.subscription_failed'" in queue_flow

print("PASS native updater patch is idempotent and preserves MainActivity code")
print("PASS updater requires trusted GitHub URLs, SHA-256 verification and Android install consent")
print("PASS original two-tone Android notification audio is generated and non-silent")
