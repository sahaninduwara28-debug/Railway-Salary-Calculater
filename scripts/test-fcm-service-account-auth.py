#!/usr/bin/env python3
"""Validate Salary Pro's dedicated FCM service-account credentials without sending messages."""
from __future__ import annotations

import json
import os
import sys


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

    # Deliberately do not print the access token or send any FCM message.
    print("PASS: FCM service-account JSON is valid.")
    print(f"PASS: Google OAuth authentication succeeded for project {project_id}.")
    print("PASS: No FCM message was sent.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        # Avoid printing credential material or OAuth response payloads.
        print(f"ERROR: FCM credential check failed ({type(exc).__name__}): {exc}", file=sys.stderr)
        raise SystemExit(1)
