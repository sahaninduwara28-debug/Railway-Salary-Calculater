#!/usr/bin/env python3
"""Create/verify the dedicated Salary Pro Admin Firebase Android app and SHA-1.

This uses the existing GitHub Actions Firebase deploy service account. It never
prints or commits the service-account JSON. If Management API permissions are
not granted, it emits a warning and leaves the APK build usable for
Email/Password sign-in; Google Sign-In remains explicitly unconfigured.
"""
from pathlib import Path
import base64
import json
import os
import re
import sys
import time

from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

ROOT = Path(__file__).resolve().parents[1]
APP_DIR = ROOT / "android" / "app"
META = json.loads((ROOT / "admin" / "app-meta.json").read_text(encoding="utf-8"))
STATUS_FILE = ROOT / "admin" / "google-auth-config-status.json"
PROJECT_ID = "railway-salary-calculato-1fd86"
PACKAGE = META["applicationId"]
DISPLAY_NAME = "Salary Pro Admin"
SHA1 = re.sub(r"[^0-9a-f]", "", os.environ.get("ADMIN_DEBUG_SHA1", "").lower())

def status(configured, message, app_id=None):
    payload = {
        "googleSignInConfigured": bool(configured),
        "packageName": PACKAGE,
        "firebaseProjectId": PROJECT_ID,
        "signingSha1Registered": bool(configured),
        "message": message,
    }
    if app_id:
        payload["firebaseAndroidAppId"] = app_id
    STATUS_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def ensure_google_services_plugin():
    root_gradle = ROOT / "android" / "build.gradle"
    app_gradle = APP_DIR / "build.gradle"
    if not root_gradle.is_file() or not app_gradle.is_file():
        raise RuntimeError("Android Gradle files are missing.")
    root_text = root_gradle.read_text(encoding="utf-8")
    app_text = app_gradle.read_text(encoding="utf-8")
    if "com.google.gms:google-services" not in root_text:
        marker = re.search(r"(dependencies\s*\{)", root_text)
        if not marker:
            raise RuntimeError("Could not find root Gradle dependencies for Google services plugin.")
        root_text = root_text[:marker.end()] + "\n        classpath 'com.google.gms:google-services:4.4.2'" + root_text[marker.end():]
        root_gradle.write_text(root_text, encoding="utf-8")
    if "com.google.gms.google-services" not in app_text:
        app_text += "\napply plugin: 'com.google.gms.google-services'\n"
        app_gradle.write_text(app_text, encoding="utf-8")

def operation_result(session, operation):
    if operation.get("done") is True:
        if operation.get("error"):
            raise RuntimeError("Firebase Management API operation failed: " + json.dumps(operation["error"]))
        return operation.get("response", {})
    name = operation.get("name")
    if not name:
        return operation
    for _ in range(45):
        time.sleep(2)
        response = session.get("https://firebase.googleapis.com/v1beta1/" + name, timeout=30)
        response.raise_for_status()
        result = response.json()
        if result.get("done"):
            if result.get("error"):
                raise RuntimeError("Firebase Management API operation failed: " + json.dumps(result["error"]))
            return result.get("response", {})
    raise RuntimeError("Firebase Android app provisioning did not finish within 90 seconds.")

def main():
    if not SHA1 or len(SHA1) != 40:
        raise RuntimeError("Admin APK signing SHA-1 is missing or invalid.")

    # A manually provided Admin config takes precedence and must target the
    # exact Admin package. Never fall back to the Employee google-services.json.
    config_path = APP_DIR / "google-services.json"
    if not config_path.is_file():
        raw_service_account = os.environ.get("FIREBASE_SERVICE_ACCOUNT", "").strip()
        if not raw_service_account:
            status(False, "FIREBASE_SERVICE_ACCOUNT is not available to register the Admin Firebase Android app.")
            print("::warning::No Firebase service account is available. Native Google Sign-In is not configured; Email/Password login remains available.")
            return
        try:
            service_account_info = json.loads(raw_service_account)
            credentials = service_account.Credentials.from_service_account_info(
                service_account_info,
                scopes=["https://www.googleapis.com/auth/cloud-platform"],
            )
            session = AuthorizedSession(credentials)

            base = f"https://firebase.googleapis.com/v1beta1/projects/{PROJECT_ID}/androidApps"
            listing = session.get(base, params={"pageSize": 100}, timeout=30)
            listing.raise_for_status()
            apps = listing.json().get("apps", [])
            android_app = next((app for app in apps if app.get("packageName") == PACKAGE), None)

            if android_app is None:
                created = session.post(
                    base,
                    json={"displayName": DISPLAY_NAME, "packageName": PACKAGE},
                    timeout=30,
                )
                created.raise_for_status()
                android_app = operation_result(session, created.json())
                print("Registered the dedicated Salary Pro Admin Android app in Firebase.")

            app_id = android_app.get("appId")
            if not app_id:
                raise RuntimeError("Firebase Management API did not return the Admin Android app ID.")

            sha_url = f"https://firebase.googleapis.com/v1beta1/projects/{PROJECT_ID}/androidApps/{app_id}/sha"
            sha_list = session.get(sha_url, timeout=30)
            sha_list.raise_for_status()
            known = {
                re.sub(r"[^0-9a-f]", "", item.get("shaHash", "").lower())
                for item in sha_list.json().get("certificates", [])
            }
            if SHA1 not in known:
                added = session.post(sha_url, json={"shaHash": SHA1}, timeout=30)
                added.raise_for_status()
                operation_result(session, added.json())
                print("Registered the stable Admin APK SHA-1 fingerprint in Firebase.")

            firebase_config = None
            registered_sha = set()
            for attempt in range(10):
                config_response = session.get(
                    f"https://firebase.googleapis.com/v1beta1/projects/{PROJECT_ID}/androidApps/{app_id}/config",
                    timeout=30,
                )
                config_response.raise_for_status()
                config_json = config_response.json()
                config_contents = base64.b64decode(config_json["configFileContents"])
                candidate = json.loads(config_contents.decode("utf-8"))
                candidate_clients = [
                    item for item in candidate.get("client", [])
                    if item.get("client_info", {}).get("android_client_info", {}).get("package_name") == PACKAGE
                ]
                candidate_oauth = candidate_clients[0].get("oauth_client", []) if len(candidate_clients) == 1 else []
                registered_sha = {
                    re.sub(r"[^0-9a-f]", "", item.get("android_info", {}).get("certificate_hash", "").lower())
                    for item in candidate_oauth
                    if item.get("client_type") == 1
                }
                firebase_config = candidate
                if SHA1 in registered_sha:
                    break
                if attempt < 9:
                    time.sleep(3)

            if SHA1 not in registered_sha:
                status(False, "Firebase Android app exists, but its downloaded OAuth config does not yet contain the Admin signing SHA-1.", app_id)
                print("::warning::Firebase Android app is registered, but Google OAuth is not ready for the Admin signing SHA-1.")
                print("::warning::The APK will build with the native plugin included and Email/Password login; Google Sign-In needs a refreshed Admin google-services.json.")
                return

            config_path.write_text(
                json.dumps(firebase_config, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            print("Downloaded the Firebase configuration for the dedicated Admin Android app.")
        except Exception as error:
            # Keep the build available for Email/Password and screenshot testing.
            # The Google button will explain the missing Firebase Android setup.
            status(False, "Firebase Management API could not register/download the Admin Android configuration.")
            print("::warning::Could not complete Admin Firebase Android registration: " + str(error)[:600])
            print("::warning::Google Sign-In will remain unavailable in this APK until the Firebase Management API permission is granted or ADMIN_GOOGLE_SERVICES_JSON is supplied.")
            return
    else:
        app_id = None

    firebase_config = json.loads(config_path.read_text(encoding="utf-8"))
    project = firebase_config.get("project_info", {}).get("project_id")
    matching = [
        item for item in firebase_config.get("client", [])
        if item.get("client_info", {}).get("android_client_info", {}).get("package_name") == PACKAGE
    ]
    if project != PROJECT_ID or len(matching) != 1:
        raise RuntimeError("google-services.json must belong to the correct Firebase project and lk.salarypro.admin package.")

    # Verify the SHA-1 is included in an Android OAuth client. If the management
    # API created the app above this is reflected in the downloaded SDK config.
    oauth_clients = matching[0].get("oauth_client", [])
    registered_sha = {
        re.sub(r"[^0-9a-f]", "", client.get("android_info", {}).get("certificate_hash", "").lower())
        for client in oauth_clients
        if client.get("client_type") == 1
    }
    if SHA1 not in registered_sha:
        status(False, "Admin Firebase Android app config does not contain the current signing SHA-1.", app_id)
        config_path.unlink(missing_ok=True)
        print("::warning::The Admin Firebase config does not contain the current APK SHA-1. Google Sign-In remains unavailable; Email/Password login can still be used.")
        return

    ensure_google_services_plugin()
    status(True, "Dedicated Firebase Android app and Admin signing fingerprint are configured.", app_id)
    print("Verified Firebase Android configuration for lk.salarypro.admin.")
    print("Admin Google Sign-In configuration: ready.")

if __name__ == "__main__":
    main()
