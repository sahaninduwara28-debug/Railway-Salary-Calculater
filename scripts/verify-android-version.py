#!/usr/bin/env python3
"""Verify Capacitor's generated Android version metadata matches package.json."""
from pathlib import Path
import json
import re
import sys

root = Path(__file__).resolve().parents[1]
package = json.loads((root / "package.json").read_text(encoding="utf-8"))
version = str(package.get("version", "")).strip()
match = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)", version)
if not match:
    raise SystemExit(f"ERROR: package.json version is not MAJOR.MINOR.PATCH: {version!r}")

major, minor, patch = (int(value) for value in match.groups())
expected_code = major * 1_000_000 + minor * 1_000 + patch
if expected_code < 1 or expected_code > 2_100_000_000:
    raise SystemExit(f"ERROR: Android versionCode is out of range: {expected_code}")

gradle_path = root / "android" / "app" / "build.gradle"
if not gradle_path.is_file():
    raise SystemExit("ERROR: Android app/build.gradle is missing. Run Capacitor setup first.")
gradle = gradle_path.read_text(encoding="utf-8")
default_config = re.search(r"(?ms)^\s*defaultConfig\s*\{(.*?)^\s*\}", gradle)
if not default_config:
    raise SystemExit("ERROR: Could not find Android defaultConfig block.")
body = default_config.group(1)
code_match = re.search(r"(?m)^\s*versionCode\s+(\d+)\s*$", body)
name_match = re.search(r'(?m)^\s*versionName\s+"([^"]+)"\s*$', body)
if not code_match or not name_match:
    raise SystemExit("ERROR: Android versionCode or versionName is missing.")
actual_code = int(code_match.group(1))
actual_name = name_match.group(1)
if actual_code != expected_code:
    raise SystemExit(f"ERROR: Android versionCode {actual_code} does not match expected {expected_code}.")
if actual_name != version:
    raise SystemExit(f"ERROR: Android versionName {actual_name!r} does not match package.json {version!r}.")

print(f"PASS Android versionName={actual_name}")
print(f"PASS Android versionCode={actual_code}")
print(f"PASS package.json and native Android version metadata are aligned.")
