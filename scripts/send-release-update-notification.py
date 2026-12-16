#!/usr/bin/env python3
"""Send a release announcement to Salary Pro Android installs subscribed to FCM."""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.request
from urllib.parse import urlparse

TOPIC = "salary-pro-updates"
ANDROID_CHANNEL_ID = "salary_pro_updates_custom_sound_v3"
FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"


def normalize_version(value: str) -> str:
    raw = str(value or "").strip()
    match = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)", raw, flags=re.IGNORECASE)
    if not match:
        raise ValueError("Release tag must use vMAJOR.MINOR.PATCH, for example v3.6.12.")
    return ".".join(str(int(part)) for part in match.groups())


def build_message(release_tag: str, release_url: str) -> dict:
    version = normalize_version(release_tag)
    parsed = urlparse(str(release_url or "").strip())
    if parsed.scheme != "https" or parsed.netloc.lower() != "github.com":
        raise ValueError("Release URL must be an HTTPS github.com URL.")
    if not parsed.path.endswith(f"/releases/tag/v{version}"):
        raise ValueError("Release URL tag must match the release version.")

    return {
        "topic": TOPIC,
        "notification": {
            "title": f"Salary Pro V{version} – Update Available",
            "body": f"නව V{version} update එකක් තිබේ. Settings → App Updates වෙත ගොස් update කරගන්න.",
        },
        "data": {
            "type": "app_update",
            "version": version,
            "release_url": str(release_url),
        },
        "android": {
            "priority": "HIGH",
            "notification": {
                "channel_id": ANDROID_CHANNEL_ID,
                "sound": "salarypro_notification_chime",
                "icon": "ic_stat_salarypro_train",
                "tag": f"salary-pro-update-{version}",
            },
        },
    }


def send_message(project_id: str, service_account_json: str, message: dict) -> dict:
    try:
        account_info = json.loads(service_account_json)
    except json.JSONDecodeError as error:
        raise ValueError("FIREBASE_FCM_SERVICE_ACCOUNT is not valid JSON.") from error

    if not isinstance(account_info, dict) or account_info.get("project_id") != project_id:
        raise ValueError("The Firebase service account project_id does not match FCM_PROJECT_ID.")

    # Import authentication only in the release sender so the payload tests need no network dependencies.
    try:
        from google.auth.transport.requests import Request
        from google.oauth2 import service_account
    except ImportError as error:
        raise RuntimeError('Install the "google-auth[requests]" package before sending FCM messages.') from error

    credentials = service_account.Credentials.from_service_account_info(
        account_info,
        scopes=[FCM_SCOPE],
    )
    credentials.refresh(Request())
    endpoint = f"https://fcm.googleapis.com/v1/projects/{project_id}/messages:send"
    body = json.dumps({"message": message}, ensure_ascii=False).encode("utf-8")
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
        if error.code == 403:
            raise RuntimeError(
                "FCM rejected the sender. Enable the Firebase Cloud Messaging API and grant "
                "the GitHub deployment service account the Firebase Cloud Messaging API Admin role. "
                f"Details: {details}"
            ) from error
        raise RuntimeError(f"FCM send failed with HTTP {error.code}: {details}") from error
    except urllib.error.URLError as error:
        raise RuntimeError(f"Could not reach Firebase Cloud Messaging: {error.reason}") from error


def main() -> int:
    project_id = str(os.environ.get("FCM_PROJECT_ID", "")).strip()
    service_account_json = os.environ.get("FIREBASE_FCM_SERVICE_ACCOUNT", "")
    release_tag = str(os.environ.get("RELEASE_TAG", "")).strip()
    release_url = str(os.environ.get("RELEASE_URL", "")).strip()
    if not project_id:
        raise ValueError("FCM_PROJECT_ID is required.")
    if not service_account_json:
        raise ValueError("FIREBASE_FCM_SERVICE_ACCOUNT GitHub secret is required.")

    message = build_message(release_tag, release_url)
    response = send_message(project_id, service_account_json, message)
    message_name = response.get("name", "FCM accepted the request")
    print(f"PASS: release notification sent to topic {TOPIC} for {message['data']['version']}.")
    print(message_name)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise SystemExit(1)
