#!/usr/bin/env python3
"""Send an explicitly labelled FCM test alert to all Salary Pro update-topic subscribers."""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

PROJECT_ID = "railway-salary-calculato-1fd86"
TOPIC = "salary-pro-updates"
CHANNEL_ID = "salary_pro_updates_custom_sound_v3"


def main() -> None:
    if os.environ.get("CONFIRM_BROADCAST", "").strip().lower() != "yes":
        raise SystemExit("Refusing to send: CONFIRM_BROADCAST must be exactly 'yes'.")

    raw = os.environ.get("FIREBASE_FCM_SERVICE_ACCOUNT", "")
    if not raw:
        raise SystemExit("FIREBASE_FCM_SERVICE_ACCOUNT secret is missing.")
    info = json.loads(raw)
    if not isinstance(info, dict) or info.get("type") != "service_account":
        raise SystemExit("The FCM credential is not a service-account JSON object.")
    if info.get("project_id") != PROJECT_ID:
        raise SystemExit("The FCM service-account project_id does not match the app project.")

    from google.auth.transport.requests import Request
    from google.oauth2 import service_account

    credentials = service_account.Credentials.from_service_account_info(
        info, scopes=["https://www.googleapis.com/auth/firebase.messaging"]
    )
    credentials.refresh(Request())
    message = {
        "topic": TOPIC,
        "notification": {
            "title": "TEST: Salary Pro FCM Notification",
            "body": "මෙය පරීක්ෂණ දැනුම්දීමක් පමණි. App update එකක් නොවේ. ඔබට කිසිවක් කිරීමට අවශ්‍ය නැත.",
        },
        "data": {
            "type": "app_update",
            "version": "3.6.27",
            "test": "true",
        },
        "android": {
            "priority": "HIGH",
            "notification": {
                "channel_id": CHANNEL_ID,
                "sound": "salarypro_notification_chime",
                "tag": "salary-pro-fcm-test-3.6.27",
            },
        },
    }
    payload = json.dumps({"message": message}, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(
        f"https://fcm.googleapis.com/v1/projects/{PROJECT_ID}/messages:send",
        data=payload,
        headers={
            "Authorization": f"Bearer {credentials.token}",
            "Content-Type": "application/json; charset=utf-8",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            result = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        details = error.read().decode("utf-8", errors="replace")[:1000]
        raise SystemExit(f"FCM send failed (HTTP {error.code}): {details}") from error

    print(f"FCM accepted TEST broadcast for topic {TOPIC}.")
    print(result.get("name", "FCM accepted the message."))


if __name__ == "__main__":
    main()
