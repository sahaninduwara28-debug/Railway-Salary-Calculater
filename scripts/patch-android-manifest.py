#!/usr/bin/env python3
"""Harden the generated Android app manifest and add required notification permissions."""
from pathlib import Path
import re
import sys

ANDROID_BACKUP_ATTRIBUTE = 'android:allowBackup="false"'
REQUIRED_PERMISSIONS = (
    "android.permission.INTERNET",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.SCHEDULE_EXACT_ALARM",
)


def patch_manifest_text(source: str) -> tuple[str, bool]:
    """Disable Android Auto Backup while preserving app and plugin manifest entries."""
    application_tags = list(re.finditer(r"<application\b[^>]*>", source, re.S))
    if len(application_tags) != 1:
        raise RuntimeError(
            "Expected exactly one application element in the main Android manifest; "
            f"found {len(application_tags)}."
        )

    match = application_tags[0]
    tag = match.group(0)
    backup = re.search(r'\bandroid:allowBackup\s*=\s*("[^"]*"|\'[^\']*\')', tag)
    if backup:
        new_tag = tag[:backup.start()] + ANDROID_BACKUP_ATTRIBUTE + tag[backup.end():]
    else:
        new_tag = tag[:-1].rstrip() + " " + ANDROID_BACKUP_ATTRIBUTE + ">"

    updated = source[:match.start()] + new_tag + source[match.end():]
    for permission in REQUIRED_PERMISSIONS:
        if permission in updated:
            continue
        marker = "<application"
        if marker not in updated:
            raise RuntimeError("Could not locate application tag in AndroidManifest.xml.")
        updated = updated.replace(
            marker,
            f'<uses-permission android:name="{permission}" />\n    {marker}',
            1,
        )
    return updated, updated != source


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    manifest = root / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
    if not manifest.is_file():
        print(
            "ERROR: AndroidManifest.xml not found. Run npx cap sync android first.",
            file=sys.stderr,
        )
        return 1

    source = manifest.read_text(encoding="utf-8")
    try:
        updated, changed = patch_manifest_text(source)
    except Exception as error:
        print(f"ERROR: Android manifest hardening failed: {error}", file=sys.stderr)
        return 1

    if changed:
        manifest.write_text(updated, encoding="utf-8")
    print("Android notification permissions configured.")
    print("PASS: Android Auto Backup disabled for Salary Pro app data.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
