#!/usr/bin/env python3
"""Offline regression tests for Salary Pro release push notifications."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "salary_pro_release_push_sender",
    ROOT / "scripts" / "send-release-update-notification.py",
)
assert SPEC and SPEC.loader
sender = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(sender)

message = sender.build_message(
    "v3.6.24",
    "https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/releases/tag/v3.6.24",
)
assert message["topic"] == "salary-pro-updates"
assert message["notification"]["title"] == "Salary Pro V3.6.24 – Update Available"
assert "V3.6.24" in message["notification"]["body"]
assert message["data"] == {
    "type": "app_update",
    "version": "3.6.24",
    "release_url": "https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/releases/tag/v3.6.24",
}
assert message["android"]["priority"] == "HIGH"
assert message["android"]["notification"]["channel_id"] == "salary_pro_updates_custom_sound_v3"
assert message["android"]["notification"]["sound"] == "salarypro_notification_chime"
assert message["android"]["notification"]["icon"] == "ic_stat_salarypro_train"

for bad_tag in ("latest", "v3.6", "3.6.24-beta", "v3.6.24/extra"):
    try:
        sender.build_message(
            bad_tag,
            "https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/releases/tag/v3.6.24",
        )
    except ValueError:
        pass
    else:
        raise AssertionError(f"Invalid release tag was accepted: {bad_tag}")

try:
    sender.build_message("v3.6.24", "http://github.com/example/release")
except ValueError:
    pass
else:
    raise AssertionError("An insecure HTTP release URL was accepted.")

package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
app_version = package["version"]
assert isinstance(app_version, str) and len(app_version.split(".")) == 3
assert package["dependencies"]["@capacitor-firebase/messaging"] == "7.5.0"

native_auth = (ROOT / "src" / "native-auth.js").read_text(encoding="utf-8")
assert "import { FirebaseMessaging } from '@capacitor-firebase/messaging';" in native_auth
assert "window.SalaryProFirebaseMessaging = FirebaseMessaging;" in native_auth

html = (ROOT / "www" / "index.html").read_text(encoding="utf-8")
assert f'meta name="application-version" content="{app_version}"' in html
assert "ensureSalaryProUpdatePushSubscription(false)" in html
assert "messaging.subscribeToTopic({topic:SALARY_PRO_UPDATE_TOPIC})" in html
assert "messaging.requestPermissions()" in html
assert "salary_pro_updates_custom_sound_v3" in html
assert "const SALARY_PRO_UPDATE_NOTIFICATION_CHANNEL_ID='salary_pro_updates_custom_sound_v3';" in html
assert "sound:SALARY_PRO_NOTIFICATION_SOUND+'.wav'" in html.split("async function ensureSalaryProUpdateNotificationChannel(messaging)", 1)[1].split("function bindSalaryProReleaseNotificationListeners", 1)[0]
assert "notificationReceived" in html
assert "Settings → App Updates" in html
assert "salary_pro_reminders_custom_sound_v10" in html
assert "salary_pro_updates_custom_sound_v3" in html
local_permission = html.split("async function requestSalaryProNotificationPermission()", 1)[1].split("\nfunction nextLocalDate", 1)[0]
assert "pushGranted" not in local_permission
assert "p.display==='granted'" in local_permission


workflow = (ROOT / ".github" / "workflows" / "android-apk.yml").read_text(encoding="utf-8")
assert "scripts/test-release-update-notification.py" in workflow
assert "scripts/send-release-update-notification.py" in workflow
assert "secrets.FIREBASE_FCM_SERVICE_ACCOUNT" in workflow
assert "          - release_test" in workflow
assert "      - 'release-test/v*'" in workflow
assert "startsWith(github.ref, 'refs/heads/release-test/')" in workflow
assert "startsWith(github.ref, 'refs/heads/release/v')" in workflow
publish_env = workflow.split("SALARY_PRO_PUBLISH_RELEASE:", 1)[1].split("\n", 1)[0]
assert "release-test/" not in publish_env
assert "github.event_name == 'workflow_dispatch'" not in publish_env
assert "startsWith(github.ref, 'refs/heads/release/v')" in publish_env
assert "Salary-Pro-Android-" in workflow

assert "SALARY_PRO_PUBLISH_RELEASE:" in workflow
workflow_lines = workflow.splitlines()
assert any(
    workflow_lines[i] == "      - name: Publish Salary Pro GitHub Release"
    and workflow_lines[i + 1] == "        if: ${{ env.SALARY_PRO_PUBLISH_RELEASE == 'true' }}"
    for i in range(len(workflow_lines) - 1)
)
assert any(
    workflow_lines[i] == "      - name: Notify subscribed Android apps about the new release"
    and workflow_lines[i + 1] == "        if: ${{ env.SALARY_PRO_PUBLISH_RELEASE == 'true' }}"
    for i in range(len(workflow_lines) - 1)
)
assert "&& 'Release-Test'" in workflow


validate_script = (ROOT / "scripts" / "test-fcm-service-account-auth.py").read_text(encoding="utf-8")
assert '"validate_only": True' in validate_script
assert "No notification was delivered" in validate_script
assert "FCM_PROJECT_ID: railway-salary-calculato-1fd86" in workflow
assert workflow.index("Verify FCM API permission") < workflow.index("Build APK")
assert workflow.index("gh release create") < workflow.index("scripts/send-release-update-notification.py")
assert '--json isDraft,isPrerelease,assets > existing-release.json' in workflow
assert "Verified existing production release; continuing so a failed FCM notification can be retried." in workflow

print("PASS FCM release announcement payload and channel")
print("PASS release tag and HTTPS URL validation")
print("PASS Capacitor 7 Firebase Messaging integration")
print("PASS Android permission, topic subscription and foreground notification wiring")
print("PASS GitHub release workflow sends after APK release publication")
