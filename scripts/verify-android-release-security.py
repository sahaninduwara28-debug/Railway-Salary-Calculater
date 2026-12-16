#!/usr/bin/env python3
"""Verify security-critical Android manifest attributes and exported-component policy."""
from pathlib import Path
import argparse
import os
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET

ANDROID_NS = "{http://schemas.android.com/apk/res/android}"
MINIMUM_SUPPORTED_ANDROID_API = 26

# Exported dependency components are allow-listed by exact name and required guard.
# Do not blanket-disable the Firebase callback activities: browsers must be able to
# return OAuth/reCAPTCHA results through their narrow app-specific URI schemes.
EXPECTED_EXPORTED_COMPONENTS = {
    ("activity", "lk.salarypro.ultimate.MainActivity"),
    ("activity", "com.google.firebase.auth.internal.GenericIdpActivity"),
    ("activity", "com.google.firebase.auth.internal.RecaptchaActivity"),
    ("service", "com.google.android.gms.auth.api.signin.RevocationBoundService"),
    ("receiver", "com.google.firebase.iid.FirebaseInstanceIdReceiver"),
    ("receiver", "androidx.profileinstaller.ProfileInstallReceiver"),
}

DEPENDENCY_PERMISSIONS = {
    ("service", "com.google.android.gms.auth.api.signin.RevocationBoundService"):
        "com.google.android.gms.auth.api.signin.permission.REVOCATION_NOTIFICATION",
    ("receiver", "com.google.firebase.iid.FirebaseInstanceIdReceiver"):
        "com.google.android.c2dm.permission.SEND",
    ("receiver", "androidx.profileinstaller.ProfileInstallReceiver"):
        "android.permission.DUMP",
}


def _intent_filter_summary(component: ET.Element) -> list[dict]:
    summaries = []
    for intent_filter in component.findall("intent-filter"):
        summaries.append({
            "actions": {
                item.get(ANDROID_NS + "name", "")
                for item in intent_filter.findall("action")
            },
            "categories": {
                item.get(ANDROID_NS + "name", "")
                for item in intent_filter.findall("category")
            },
            "data": {
                (
                    item.get(ANDROID_NS + "scheme", ""),
                    item.get(ANDROID_NS + "host", ""),
                    item.get(ANDROID_NS + "path", ""),
                )
                for item in intent_filter.findall("data")
            },
        })
    return summaries


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise RuntimeError(message)


def audit_manifest_xml(
    manifest_xml: str,
    minimum_api: int = MINIMUM_SUPPORTED_ANDROID_API,
) -> dict:
    try:
        root = ET.fromstring(manifest_xml)
    except ET.ParseError as error:
        raise RuntimeError(f"Android manifest output is not valid XML: {error}") from error

    uses_sdk = root.find("uses-sdk")
    _require(uses_sdk is not None, "Release APK manifest is missing the uses-sdk declaration.")
    min_sdk_raw = uses_sdk.get(ANDROID_NS + "minSdkVersion")
    try:
        min_sdk = int(min_sdk_raw)
    except (TypeError, ValueError) as error:
        raise RuntimeError(f"Could not determine the APK minimum Android API: {min_sdk_raw!r}") from error
    _require(
        min_sdk >= minimum_api,
        f"Release APK minSdkVersion is {min_sdk}; required minimum is {minimum_api}.",
    )

    application = root.find("application")
    _require(application is not None, "Release APK manifest is missing the application element.")

    allow_backup = application.get(ANDROID_NS + "allowBackup")
    _require(
        allow_backup == "false",
        "Release APK must explicitly set android:allowBackup=\"false\" "
        "to keep payroll and attendance app data out of Android Auto Backup.",
    )

    debuggable = application.get(ANDROID_NS + "debuggable", "false").lower()
    _require(debuggable != "true", "Release APK is debuggable; refusing a Release security scan.")

    application_permission = application.get(ANDROID_NS + "permission")
    exported = {}
    all_components = []
    for component_tag in ("activity", "activity-alias", "service", "receiver", "provider"):
        for component in application.findall(component_tag):
            name = component.get(ANDROID_NS + "name", "(unnamed)")
            effective_exported = component.get(ANDROID_NS + "exported", "false").lower() == "true"
            effective_permission = (
                component.get(ANDROID_NS + "permission") or application_permission
            )
            entry = {
                "type": component_tag,
                "name": name,
                "exported": effective_exported,
                "permission": effective_permission,
                "intent_filters": _intent_filter_summary(component),
            }
            all_components.append(entry)
            if effective_exported:
                exported[(component_tag, name)] = entry

    actual_keys = set(exported)
    _require(
        actual_keys == EXPECTED_EXPORTED_COMPONENTS,
        "Exported Android component allow-list mismatch. "
        f"Unexpected={sorted(actual_keys - EXPECTED_EXPORTED_COMPONENTS)}; "
        f"missing={sorted(EXPECTED_EXPORTED_COMPONENTS - actual_keys)}.",
    )

    launcher = exported[("activity", "lk.salarypro.ultimate.MainActivity")]
    _require(
        any(
            "android.intent.action.MAIN" in item["actions"]
            and "android.intent.category.LAUNCHER" in item["categories"]
            for item in launcher["intent_filters"]
        ),
        "MainActivity must retain its explicit MAIN/LAUNCHER entry point.",
    )

    redirect_expectations = {
        ("activity", "com.google.firebase.auth.internal.GenericIdpActivity"):
            "genericidp",
        ("activity", "com.google.firebase.auth.internal.RecaptchaActivity"):
            "recaptcha",
    }
    for key, scheme in redirect_expectations.items():
        component = exported[key]
        filters = component["intent_filters"]
        expected_filter = {
            "actions": {"android.intent.action.VIEW"},
            "categories": {
                "android.intent.category.DEFAULT",
                "android.intent.category.BROWSABLE",
            },
            "data": {(scheme, "firebase.auth", "/")},
        }
        _require(
            filters == [expected_filter],
            f"{key[1]} must expose only the exact Firebase {scheme}://firebase.auth/ "
            "browser callback filter; do not broaden or permission-block this callback.",
        )

    for key, expected_permission in DEPENDENCY_PERMISSIONS.items():
        component = exported[key]
        _require(
            component["permission"] == expected_permission,
            f"{key[1]} lost its required dependency permission guard "
            f"(expected {expected_permission!r}, got {component['permission']!r}).",
        )

    receiver = exported[
        ("receiver", "com.google.firebase.iid.FirebaseInstanceIdReceiver")
    ]
    _require(
        any(
            "com.google.android.c2dm.intent.RECEIVE" in item["actions"]
            for item in receiver["intent_filters"]
        ),
        "FirebaseInstanceIdReceiver lost its Firebase Cloud Messaging RECEIVE action.",
    )

    profile_receiver = exported[
        ("receiver", "androidx.profileinstaller.ProfileInstallReceiver")
    ]
    profile_actions = {
        "androidx.profileinstaller.action.INSTALL_PROFILE",
        "androidx.profileinstaller.action.SKIP_FILE",
        "androidx.profileinstaller.action.SAVE_PROFILE",
        "androidx.profileinstaller.action.BENCHMARK_OPERATION",
    }
    _require(
        profile_actions.issubset(set().union(*(
            item["actions"] for item in profile_receiver["intent_filters"]
        ))),
        "ProfileInstallReceiver lost one or more expected tooling-only profile actions.",
    )

    return {
        "min_sdk": min_sdk,
        "allow_backup": allow_backup,
        "debuggable": debuggable,
        "exported_components": [
            {
                "type": item["type"],
                "name": item["name"],
                "permission": item["permission"],
                "intent_filters": len(item["intent_filters"]),
            }
            for item in exported.values()
        ],
    }


def find_apkanalyzer() -> str:
    found = shutil.which("apkanalyzer")
    if found:
        return found

    sdk_roots = {
        os.environ.get("ANDROID_HOME"),
        os.environ.get("ANDROID_SDK_ROOT"),
    }
    for raw_root in filter(None, sdk_roots):
        sdk_root = Path(raw_root)
        candidates = list(sdk_root.glob("cmdline-tools/*/bin/apkanalyzer"))
        candidates += list(sdk_root.glob("tools/bin/apkanalyzer"))
        for candidate in sorted(candidates):
            if candidate.is_file():
                return str(candidate)
    raise RuntimeError("apkanalyzer was not found in PATH or the configured Android SDK.")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apk", required=True, type=Path)
    args = parser.parse_args()

    if not args.apk.is_file():
        raise SystemExit(f"ERROR: Release APK not found: {args.apk}")

    try:
        tool = find_apkanalyzer()
        completed = subprocess.run(
            [tool, "manifest", "print", str(args.apk)],
            check=True,
            capture_output=True,
            text=True,
        )
        result = audit_manifest_xml(completed.stdout)
    except (RuntimeError, subprocess.CalledProcessError) as error:
        detail = getattr(error, "stderr", "") or str(error)
        print(f"ERROR: Android Release APK security audit failed: {detail}", file=sys.stderr)
        return 1

    print(f"PASS: Release APK minimum Android API is {result['min_sdk']}.")
    print("PASS: Android Auto Backup is disabled.")
    print("PASS: Release APK is not debuggable.")
    print("PASS: exported Android component allow-list matches expected dependency components.")
    print("PASS: Firebase OAuth and reCAPTCHA callbacks use exact app-specific URI filters.")
    print("PASS: Google Play Services, Firebase Messaging and ProfileInstaller permission guards remain intact.")
    print(f"Exported Android components reviewed: {len(result['exported_components'])}")
    for component in result["exported_components"]:
        print(
            "EXPORTED:",
            component["type"],
            component["name"],
            "permission=" + str(component["permission"]),
            "intent_filters=" + str(component["intent_filters"]),
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
