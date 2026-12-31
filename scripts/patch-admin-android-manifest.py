#!/usr/bin/env python3
"""Configure the dedicated Salary Pro Admin Android application."""
from pathlib import Path
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / "android"
APP = ANDROID / "app"
META = json.loads((ROOT / "admin" / "app-meta.json").read_text(encoding="utf-8"))

manifest = APP / "src" / "main" / "AndroidManifest.xml"
if not manifest.is_file():
    raise SystemExit("ERROR: AndroidManifest.xml not found after Capacitor sync.")

text = manifest.read_text(encoding="utf-8")
app_match = re.search(r"<application\b([^>]*)>", text, flags=re.S)
if not app_match:
    raise SystemExit("ERROR: AndroidManifest.xml has no application element.")

attrs = app_match.group(1)
def set_attr(source, name, value):
    pattern = rf'\s+{re.escape(name)}="[^"]*"'
    replacement = f' {name}="{value}"'
    if re.search(pattern, source):
        return re.sub(pattern, replacement, source, count=1)
    return source + replacement

for key, value in (
    ("android:icon", "@mipmap/ic_launcher"),
    ("android:roundIcon", "@mipmap/ic_launcher_round"),
    ("android:label", "@string/salarypro_admin_app_name"),
    ("android:allowBackup", "false"),
    ("android:usesCleartextTraffic", "false"),
):
    attrs = set_attr(attrs, key, value)

text = text[:app_match.start(1)] + attrs + text[app_match.end(1):]

permissions = [
    "android.permission.INTERNET",
]
for permission in permissions:
    tag = f'<uses-permission android:name="{permission}" />'
    if permission not in text:
        marker = "<application"
        pos = text.find(marker)
        if pos < 0:
            raise SystemExit("ERROR: Unable to insert Android permissions.")
        text = text[:pos] + tag + "\n    " + text[pos:]

manifest.write_text(text, encoding="utf-8")

values = APP / "src" / "main" / "res" / "values"
values.mkdir(parents=True, exist_ok=True)
(values / "salarypro_admin_strings.xml").write_text(
    """<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="salarypro_admin_app_name">Salary Pro Admin</string>
</resources>
""",
    encoding="utf-8",
)

gradle = APP / "build.gradle"
if not gradle.is_file():
    raise SystemExit("ERROR: app/build.gradle was not generated.")

gradle_text = gradle.read_text(encoding="utf-8")
version = str(META["version"])
if not re.fullmatch(r"\d+\.\d+\.\d+", version):
    raise SystemExit("ERROR: Admin app version must be MAJOR.MINOR.PATCH.")
major, minor, patch = (int(x) for x in version.split("."))
version_code = major * 1_000_000 + minor * 1_000 + patch

default = re.search(r"(defaultConfig\s*\{)(.*?)(\n\s*\})", gradle_text, flags=re.S)
if not default:
    raise SystemExit("ERROR: Cannot locate the Android defaultConfig block.")
body = default.group(2)
for key, value in (
    ("versionCode", str(version_code)),
    ("versionName", f'"{version}"'),
):
    pattern = rf"(?m)^([ \t]*){key}[ \t]+.*$"
    if re.search(pattern, body):
        body = re.sub(pattern, lambda match: f"{match.group(1)}{key} {value}", body, count=1)
    else:
        body = body.rstrip() + f"\n        {key} {value}\n"

gradle_text = (
    gradle_text[:default.start()]
    + default.group(1)
    + body
    + default.group(3)
    + gradle_text[default.end():]
)
gradle.write_text(gradle_text, encoding="utf-8")

print(
    f"Configured {META['applicationId']} version {version} "
    f"(versionCode {version_code}), backup disabled, screenshots enabled."
)
