#!/usr/bin/env python3
"""Regression tests for the Salary Pro Android bank notification listener patch."""
from pathlib import Path
import importlib.util
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PATCH_PATH = ROOT / "scripts" / "patch-android-bank-notifications.py"
spec = importlib.util.spec_from_file_location("salary_pro_bank_notification_patch", PATCH_PATH)
patch = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(patch)

with tempfile.TemporaryDirectory(prefix="salary-pro-bank-listener-") as temp:
    root = Path(temp)
    java = root / "android/app/src/main/java/lk/salarypro/ultimate"
    java.mkdir(parents=True)
    main = java / "MainActivity.java"
    main.write_text(
        "package lk.salarypro.ultimate;\n"
        "import com.getcapacitor.BridgeActivity;\n"
        "public class MainActivity extends BridgeActivity {\n"
        "  @Override public void onCreate(android.os.Bundle savedInstanceState) {\n"
        "    super.onCreate(savedInstanceState);\n"
        "  }\n"
        "}\n",
        encoding="utf-8",
    )
    manifest = root / "android/app/src/main/AndroidManifest.xml"
    manifest.parent.mkdir(parents=True, exist_ok=True)
    manifest.write_text(
        '<manifest xmlns:android="http://schemas.android.com/apk/res/android">'
        '<application android:label="Salary Pro"></application></manifest>',
        encoding="utf-8",
    )

    assert patch.patch_android_project(root) == (True, True)
    plugin_path = java / "SalaryProBankNotificationAccessPlugin.java"
    service_path = java / "SalaryProBankNotificationListener.java"
    first_main = main.read_text(encoding="utf-8")
    first_manifest = manifest.read_text(encoding="utf-8")
    assert "registerPlugin(SalaryProBankNotificationAccessPlugin.class);" in first_main
    assert "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE" in first_manifest
    assert "android.service.notification.NotificationListenerService" in first_manifest
    assert patch.patch_android_project(root) == (False, False), "Patch must be idempotent."

    plugin = plugin_path.read_text(encoding="utf-8")
    service = service_path.read_text(encoding="utf-8")
    for expected in ("hasAccess", "openSettings", "setMonitoringEnabled", "getMonitoringEnabled", "getCandidates", "clearCandidate"):
        assert expected in plugin, expected
    for package_name in (
        "com.ofss.fcdb.mobile.android.phone.boc.launcher",
        "com.peoplesbank.retailbanking",
        "lk.sampath.sampathvishwa",
        "com.fg.seylan",
        "com.dfcc.digitalapp",
    ):
        assert package_name in service, package_name

    assert "Notification.EXTRA_TITLE" in service
    assert "Notification.EXTRA_TEXT" in service
    assert "salaryHint" in service
    assert "KEY_CANDIDATES" in service
    assert "transientText.toString()" in service
    assert "candidate.put(\"bankCode\"" in service
    assert "candidate.put(\"postedAt\"" in service
    assert "candidate.put(\"salaryHint\"" in service
    assert "candidate.put(\"notificationText\"" not in service
    assert "candidate.put(\"amount\"" not in service
    assert "candidate.put(\"accountNumber\"" not in service
    assert "android.permission.READ_SMS" not in plugin + service + first_manifest
    assert "QUERY_ALL_PACKAGES" not in plugin + service + first_manifest
    assert "Notification.EXTRA_BIG_TEXT" in service
    assert "showPossibleCreditNotification" in service

print("PASS notification listener bridge and Android manifest patch are idempotent.")
print("PASS plugin provides opt-in, notification-access status and local candidate controls.")
print("PASS only explicitly allow-listed banks are inspected.")
print("PASS raw notification text, account number and amount are not persisted.")
print("PASS no SMS-read or installed-app-enumeration permission is introduced.")
