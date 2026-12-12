#!/usr/bin/env python3
"""Validate FCM credentials and request schema without delivering a notification."""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request


def main() -> int:
    project_id = os.environ.get("FCM_PROJECT_ID", "").strip()
    raw = os.environ.get("FIREBASE_FCM_SERVICE_ACCOUNT", "")
    if not project_id:
        raise ValueError("FCM_PROJECT_ID is required.")
    if not raw:
        raise ValueError("FIREBASE_FCM_SERVICE_ACCOUNT GitHub secret is missing.")

    try:
        info = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError("FIREBASE_FCM_SERVICE_ACCOUNT is not valid JSON.") from exc

    if not isinstance(info, dict):
        raise ValueError("The FCM service-account JSON must be an object.")
    if info.get("type") != "service_account":
        raise ValueError("The supplied JSON is not a service-account key.")
    if info.get("project_id") != project_id:
        raise ValueError("The service-account project_id does not match FCM_PROJECT_ID.")
    if not info.get("client_email") or not info.get("private_key"):
        raise ValueError("The service-account JSON is missing required credential fields.")

    try:
        from google.auth.transport.requests import Request
        from google.oauth2 import service_account
    except ImportError as exc:
        raise RuntimeError('Install "google-auth[requests]" before running this check.') from exc

    credentials = service_account.Credentials.from_service_account_info(
        info,
        scopes=["https://www.googleapis.com/auth/firebase.messaging"],
    )
    credentials.refresh(Request())
    if not credentials.token:
        raise RuntimeError("Google OAuth did not return an access token.")

    # FCM validate_only=true validates the FCM API request and IAM permission,
    # but does not deliver the message to a topic or any app installation.
    message = {
        "topic": "salary-pro-updates",
        "notification": {
            "title": "Salary Pro FCM validation",
            "body": "Validation-only request. No notification will be delivered.",
        },
        "data": {
            "type": "app_update",
            "version": "3.6.12",
            "release_url": "https://github.com/sahaninduwara28-debug/Railway-Salary-Calculater/releases/tag/v3.6.12",
        },
        "android": {
            "priority": "HIGH",
            "notification": {
                "channel_id": "salary_pro_updates_v1",
                "sound": "salarypro_notification_chime",
            },
        },
    }
    payload = json.dumps(
        {"validate_only": True, "message": message},
        ensure_ascii=False,
    ).encode("utf-8")
    endpoint = f"https://fcm.googleapis.com/v1/projects/{project_id}/messages:send"
    request = urllib.request.Request(
        endpoint,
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
    except urllib.error.HTTPError as exc:
        details = exc.read().decode("utf-8", errors="replace")[:1200]
        if exc.code == 403:
            raise RuntimeError(
                "FCM rejected the validation request. Check the service account's "
                "Firebase Cloud Messaging API Admin role and FCM API enablement. "
                f"FCM response: {details}"
            ) from exc
        raise RuntimeError(f"FCM validation failed with HTTP {exc.code}: {details}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Could not reach Firebase Cloud Messaging: {exc.reason}") from exc

    # Never print the OAuth access token or any service-account information.
    print("PASS: FCM service-account JSON is valid.")
    print(f"PASS: Google OAuth authentication succeeded for project {project_id}.")
    print("PASS: FCM validate_only request accepted; IAM send permission is verified.")
    print("PASS: No notification was delivered.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        # Never print credential material, private keys or OAuth access tokens.
        print(f"ERROR: FCM validation failed ({type(exc).__name__}): {exc}", file=sys.stderr)
        raise SystemExit(1)
