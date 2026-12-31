#!/usr/bin/env python3
"""Prepare the isolated lk.salarypro.admin Android Gradle application."""
from pathlib import Path
import json
import os
import re

ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / "android"
APP = ANDROID / "app"
META = json.loads((ROOT / "admin" / "app-meta.json").read_text(encoding="utf-8"))
APPLICATION_ID = META["applicationId"]
PROJECT_ID = "railway-salary-calculato-1fd86"

app_gradle = APP / "build.gradle"
root_gradle = ANDROID / "build.gradle"
variables = ANDROID / "variables.gradle"
if not app_gradle.is_file() or not root_gradle.is_file() or not variables.is_file():
    raise SystemExit("ERROR: Capacitor Android Gradle project is incomplete.")

gradle_text = app_gradle.read_text(encoding="utf-8")
if not re.search(r'(?m)^\s*applicationId\s+[\'"]' + re.escape(APPLICATION_ID) + r'[\'"]', gradle_text):
    raise SystemExit(
        f"ERROR: Android applicationId is not {APPLICATION_ID}. "
        "The Admin build must not use the Employee package."
    )

# Use an independent version namespace for the Admin app.
version = str(META["version"])
if not re.fullmatch(r"\d+\.\d+\.\d+", version):
    raise SystemExit("ERROR: Admin app version must be MAJOR.MINOR.PATCH.")
major, minor, patch = (int(part) for part in version.split("."))
version_code = major * 1_000_000 + minor * 1_000 + patch
default = re.search(r"(defaultConfig\s*\{)(.*?)(\n\s*\})", gradle_text, flags=re.S)
if not default:
    raise SystemExit("ERROR: Cannot locate Android defaultConfig.")
body = default.group(2)
for key, value in (("versionCode", str(version_code)), ("versionName", f'"{version}"')):
    pattern = rf"(?m)^([ \t]*){key}[ \t]+.*$"
    if re.search(pattern, body):
        body = re.sub(pattern, lambda match: f"{match.group(1)}{key} {value}", body, count=1)
    else:
        body = body.rstrip() + f"\n        {key} {value}\n"
gradle_text = (
    gradle_text[:default.start()]
    + default.group(1) + body + default.group(3)
    + gradle_text[default.end():]
)

# Keep a separate stable Admin debug key; the Employee APK keystore is untouched.
signing_marker = "// salaryProAdminStableDebugSigning"
if signing_marker not in gradle_text:
    gradle_text += """
\n
// salaryProAdminStableDebugSigning
android {
    signingConfigs {
        debug {
            storeFile file(System.getProperty('user.home') + '/.android/salary-pro-admin-debug.keystore')
            storePassword 'android'
            keyAlias 'salaryproadmin'
            keyPassword 'android'
        }
    }
}
"""
app_gradle.write_text(gradle_text, encoding="utf-8")

# Add the optional Google Credential Manager dependencies to the native plugin build
# regardless of whether the Firebase Console JSON has been supplied yet.
# The JSON itself is still required to finish Google OAuth for lk.salarypro.admin.
variable_text = variables.read_text(encoding="utf-8")
if "rgcfaIncludeGoogle" not in variable_text:
    ext_open = re.search(r"(?m)^(\\s*ext\\s*\\{)", variable_text)
    if ext_open:
        insert_at = ext_open.end()
        variable_text = variable_text[:insert_at] + "\\n    rgcfaIncludeGoogle = true" + variable_text[insert_at:]
    else:
        variable_text += "\\n\\next {\\n    rgcfaIncludeGoogle = true\\n}\\n"
    variables.write_text(variable_text, encoding="utf-8")

raw_config = os.environ.get("ADMIN_GOOGLE_SERVICES_JSON", "").strip()
if raw_config:
    try:
        config = json.loads(raw_config)
    except json.JSONDecodeError as error:
        raise SystemExit(f"ERROR: ADMIN_GOOGLE_SERVICES_JSON is invalid JSON: {error}")

    project = config.get("project_info", {}).get("project_id")
    if project != PROJECT_ID:
        raise SystemExit(f"ERROR: Admin google-services.json project_id must be {PROJECT_ID}.")
    matching = [
        item for item in config.get("client", [])
        if item.get("client_info", {}).get("android_client_info", {}).get("package_name") == APPLICATION_ID
    ]
    if len(matching) != 1:
        raise SystemExit(
            f"ERROR: Firebase config must contain exactly one Android client for {APPLICATION_ID}. "
            "Register the Admin Android app separately in Firebase Console."
        )

    (APP / "google-services.json").write_text(
        json.dumps(config, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    if "com.google.gms:google-services" not in root_gradle.read_text(encoding="utf-8"):
        root_text = root_gradle.read_text(encoding="utf-8")
        marker = re.search(r"(dependencies\s*\{)", root_text)
        if not marker:
            raise SystemExit("ERROR: Could not locate root Gradle buildscript dependencies.")
        root_text = root_text[:marker.end()] + (
            "\n        classpath 'com.google.gms:google-services:4.4.2'"
        ) + root_text[marker.end():]
        root_gradle.write_text(root_text, encoding="utf-8")

    gradle_text = app_gradle.read_text(encoding="utf-8")
    if "com.google.gms.google-services" not in gradle_text:
        gradle_text += "\napply plugin: 'com.google.gms.google-services'\n"
        app_gradle.write_text(gradle_text, encoding="utf-8")

    print("Admin Firebase Android app config found: native Google Sign-In OAuth is configured.")
else:
    (APP / "google-services.json").unlink(missing_ok=True)
    print(
        "::warning::ADMIN_GOOGLE_SERVICES_JSON is not set. The native Google SDK is included, "
        "but Google login still requires a separate Firebase Android app for lk.salarypro.admin, "
        "its signing SHA-1, and the matching google-services.json. Email/Password remains available."
    )

print(
    f"Prepared Admin Android Gradle project: {APPLICATION_ID}, "
    f"versionName={version}, versionCode={version_code}."
)
