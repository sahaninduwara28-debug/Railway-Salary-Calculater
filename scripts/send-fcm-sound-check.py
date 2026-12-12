#!/usr/bin/env python3
"""Send one clearly labelled Salary Pro notification sound-check message."""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

PROJECT_ID = "railway-salary-calculato-1fd86"
TOPIC = "salary-pro-updates"


def main() -> int:
    raw = os.environ.get("FIREBASE_FCM_SERVICE_ACCOUNT", "")
    if not raw:
        raise ValueError("FIREBASE_FCM_SERVICE_ACCOUNT GitHub secret is required.")
    try:
        account = json.loads(raw)
    except json.JSONDecodeError as error:
        raise ValueError("FIREBASE_FCM_SERVICE_ACCOUNT is not valid JSON.") from error
    if not isinstance(account, dict) or account.get("project_id") != PROJECT_ID:
        raise ValueError("The service account project_id does not match the Salary Pro Firebase project.")

    from google.auth.transport.requests import Request
    from google.oauth2 import service_account

    credentials = service_account.Credentials.from_service_account_info(
        account,
        scopes=["https://www.googleapis.com/auth/firebase.messaging"],
    )
    credentials.refresh(Request())

    message = {
        "message": {
            "topic": TOPIC,
            "notification": {
                "title": "Salary Pro – Notification Sound Check",
                "body": "මෙය Salary Pro Notification ශබ්ද පරීක්ෂාවකි. ශබ්දය ඇසුණාදැයි පරීක්ෂා කරන්න.",
            },
            "data": {
                "type": "app_update",
                "version": "3.6.12",
                "test": "true",
                "test_kind": "sound_check",
            },
            "android": {
                "priority": "HIGH",
                "notification": {
                    "channel_id": "salary_pro_updates_v1",
                    "sound": "salarypro_notification_chime",
                    "tag": "salary-pro-sound-check-v3-6-12",
                },
            },
        }
    }
    endpoint = f"https://fcm.googleapis.com/v1/projects/{PROJECT_ID}/messages:send"
    request = urllib.request.Request(
        endpoint,
        data=json.dumps(message, ensure_ascii=False).encode("utf-8"),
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
        details = error.read().decode("utf-8", errors="replace")[:1200]
        raise RuntimeError(f"FCM sound-check send failed with HTTP {error.code}: {details}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(f"Could not reach Firebase Cloud Messaging: {error.reason}") from error

    print(f"FCM accepted one sound-check message for topic {TOPIC}.")
    print(result.get("name", "FCM accepted the request"))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise SystemExit(1)
