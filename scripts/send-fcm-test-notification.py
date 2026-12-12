#!/usr/bin/env python3
"""Send a one-time, clearly labelled FCM delivery test to Salary Pro's update topic."""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request

TOPIC = "salary-pro-updates"
PROJECT_ID = "railway-salary-calculato-1fd86"
CHANNEL_ID = "salary_pro_updates_v1"
SOUND = "salarypro_notification_chime"


def build_message() -> dict:
    return {
        "topic": TOPIC,
        "notification": {
            "title": "Salary Pro – Test Notification",
            "body": "මෙය V3.6.12 Push Notification පරීක්ෂණයකි. මෙය නව update එකක් නොවේ.",
        },
        "data": {
            "type": "app_update",
            "version": "3.6.12",
            "test": "true",
        },
        "android": {
            "priority": "HIGH",
            "notification": {
                "channel_id": CHANNEL_ID,
                "sound": SOUND,
                "tag": "salary-pro-fcm-test-v3-6-12",
            },
        },
    }


def send_message(service_account_json: str) -> dict:
    try:
        account_info = json.loads(service_account_json)
    except json.JSONDecodeError as error:
        raise ValueError("FIREBASE_FCM_SERVICE_ACCOUNT is not valid JSON.") from error
    if not isinstance(account_info, dict) or account_info.get("project_id") != PROJECT_ID:
        raise ValueError("The Firebase service account project_id does not match the expected project.")

    try:
        from google.auth.transport.requests import Request
        from google.oauth2 import service_account
    except ImportError as error:
        raise RuntimeError('Install the "google-auth[requests]" package before sending FCM messages.') from error

    credentials = service_account.Credentials.from_service_account_info(
        account_info,
        scopes=["https://www.googleapis.com/auth/firebase.messaging"],
    )
    credentials.refresh(Request())
    endpoint = f"https://fcm.googleapis.com/v1/projects/{PROJECT_ID}/messages:send"
    body = json.dumps({"message": build_message()}, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(
        endpoint,
        data=body,
        headers={
            "Authorization": f"Bearer {credentials.token}",
            "Content-Type": "application/json; charset=utf-8",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        details = error.read().decode("utf-8", errors="replace")[:1200]
        raise RuntimeError(f"FCM test send failed with HTTP {error.code}: {details}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(f"Could not reach Firebase Cloud Messaging: {error.reason}") from error


def main() -> int:
    service_account_json = os.environ.get("FIREBASE_FCM_SERVICE_ACCOUNT", "")
    if not service_account_json:
        raise ValueError("FIREBASE_FCM_SERVICE_ACCOUNT GitHub secret is required.")
    response = send_message(service_account_json)
    print(f"FCM accepted the one-time test message for topic {TOPIC}.")
    print(response.get("name", "FCM accepted the request"))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise SystemExit(1)
