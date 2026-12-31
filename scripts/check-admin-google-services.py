#!/usr/bin/env python3
"""Validate the Admin Android Firebase app and native Google OAuth SHA-1."""
from pathlib import Path
import json
import os
import re
import sys

root = Path(__file__).resolve().parents[1]
config_path = root / "android" / "app" / "google-services.json"
if not config_path.is_file():
    print("Admin native Google sign-in is not configured; Email/Password login remains available.")
    sys.exit(0)

config = json.loads(config_path.read_text(encoding="utf-8"))
package = "lk.salarypro.admin"
current = re.sub(r"[^0-9a-f]", "", os.environ.get("ADMIN_DEBUG_SHA1", "").lower())
registered = []
for client in config.get("client", []):
    info = client.get("client_info", {})
    android = info.get("android_client_info", {})
    if android.get("package_name") != package:
        continue
    for oauth in client.get("oauth_client", []):
        details = oauth.get("android_info", {})
        if oauth.get("client_type") == 1 and details:
            registered.append(re.sub(r"[^0-9a-f]", "", details.get("certificate_hash", "").lower()))

if not current:
    raise SystemExit("ERROR: Could not read the stable Admin APK signing SHA-1.")
if current not in registered:
    raise SystemExit(
        "ERROR: Admin google-services.json does not contain this Admin APK signing SHA-1. "
        f"Register {package} in Firebase Console, add SHA-1 {current}, then download a fresh "
        "google-services.json and update the ADMIN_GOOGLE_SERVICES_JSON Actions secret."
    )

print("Firebase Admin Android OAuth configuration matches the stable Admin APK signing SHA-1.")
