#!/usr/bin/env python3
"""Verify security-critical Android manifest attributes in the built Release APK."""
from pathlib import Path
import argparse
import os
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET

ANDROID_NS = "{http://schemas.android.com/apk/res/android}"
MINIMUM_SUPPORTED_ANDROID_API = 26


def audit_manifest_xml(manifest_xml: str, minimum_api: int = MINIMUM_SUPPORTED_ANDROID_API) -> dict:
    try:
        root = ET.fromstring(manifest_xml)
    except ET.ParseError as error:
        raise RuntimeError(f"Android manifest output is not valid XML: {error}") from error

    uses_sdk = root.find("uses-sdk")
    if uses_sdk is None:
        raise RuntimeError("Release APK manifest is missing the uses-sdk declaration.")
    min_sdk_raw = uses_sdk.get(ANDROID_NS + "minSdkVersion")
    try:
        min_sdk = int(min_sdk_raw)
    except (TypeError, ValueError) as error:
        raise RuntimeError(f"Could not determine the APK minimum Android API: {min_sdk_raw!r}") from error
    if min_sdk < minimum_api:
        raise RuntimeError(
            f"Release APK minSdkVersion is {min_sdk}; required minimum is {minimum_api}."
        )

    application = root.find("application")
    if application is None:
        raise RuntimeError("Release APK manifest is missing the application element.")

    allow_backup = application.get(ANDROID_NS + "allowBackup")
    if allow_backup != "false":
        raise RuntimeError(
            "Release APK must explicitly set android:allowBackup=\"false\" "
            "to keep payroll and attendance app data out of Android Auto Backup."
        )

    debuggable = application.get(ANDROID_NS + "debuggable", "false").lower()
    if debuggable == "true":
        raise RuntimeError("Release APK is debuggable; refusing a Release security scan.")

    exported = []
    for component_tag in ("activity", "activity-alias", "service", "receiver", "provider"):
        for component in application.findall(component_tag):
            if component.get(ANDROID_NS + "exported", "false").lower() == "true":
                exported.append({
                    "type": component_tag,
                    "name": component.get(ANDROID_NS + "name", "(unnamed)"),
                    "permission": component.get(ANDROID_NS + "permission"),
                    "intent_filters": len(component.findall("intent-filter")),
                })

    return {
        "min_sdk": min_sdk,
        "allow_backup": allow_backup,
        "debuggable": debuggable,
        "exported_components": exported,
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
