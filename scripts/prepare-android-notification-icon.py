#!/usr/bin/env python3
"""Prepare one monochrome railway icon for local and Firebase notifications."""
from __future__ import annotations
import re
import sys
from pathlib import Path

ICON_NAME = "ic_stat_salarypro_train"
FCM_META_NAME = "com.google.firebase.messaging.default_notification_icon"
FCM_META = (
    f'<meta-data android:name="{FCM_META_NAME}" '
    f'android:resource="@drawable/{ICON_NAME}" />'
)
VECTOR_XML = """<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFFFF"
        android:fillType="evenOdd"
        android:pathData="M10,2h4v2h2v1h2v9l2,4v2h-3l-2,-1.5h-6L7,20H4v-2l2,-4V5h2V4h2z M8,7h8v4H8z M7,13.5a1,1 0 1,0 0,2a1,1 0 1,0 0,-2z M17,13.5a1,1 0 1,0 0,2a1,1 0 1,0 0,-2z" />
</vector>
"""

def patch_manifest(path: Path) -> bool:
    if not path.is_file():
        raise RuntimeError(f"Android manifest not found: {path}")
    source = path.read_text(encoding="utf-8")
    pattern = re.compile(
        r'<meta-data\b(?=[^>]*android:name="' + re.escape(FCM_META_NAME) + r'")[^>]*/>',
        flags=re.S,
    )
    existing = pattern.search(source)
    if existing:
        if existing.group(0) == FCM_META:
            return False
        source = source[:existing.start()] + FCM_META + source[existing.end():]
    else:
        app_open = re.search(r"<application\b[^>]*>", source, flags=re.S)
        app_close = re.search(r"</application\s*>", source, flags=re.S)
        if not app_open or not app_close or app_open.end() > app_close.start():
            raise RuntimeError("Could not locate the Android application element.")
        source = source[:app_close.start()] + "        " + FCM_META + "\n    " + source[app_close.start():]
    if len(pattern.findall(source)) != 1:
        raise RuntimeError("Firebase default notification icon metadata must appear exactly once.")
    path.write_text(source, encoding="utf-8")
    return True

def prepare_project(root: Path) -> tuple[bool, bool]:
    root = Path(root)
    drawable = root / "android" / "app" / "src" / "main" / "res" / "drawable"
    drawable.mkdir(parents=True, exist_ok=True)
    icon_path = drawable / f"{ICON_NAME}.xml"
    icon_changed = not icon_path.is_file() or icon_path.read_text(encoding="utf-8") != VECTOR_XML
    if icon_changed:
        icon_path.write_text(VECTOR_XML, encoding="utf-8")
    manifest_path = root / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
    manifest_changed = patch_manifest(manifest_path)
    return icon_changed, manifest_changed

if __name__ == "__main__":
    try:
        icon_changed, manifest_changed = prepare_project(Path(__file__).resolve().parents[1])
    except Exception as error:
        print(f"ERROR: Could not prepare Salary Pro train notification icon: {error}", file=sys.stderr)
        raise SystemExit(1)
    print("Salary Pro train small notification icon: " + ("created" if icon_changed else "already current"))
    print("Firebase default notification icon metadata: " + ("configured" if manifest_changed else "already configured"))
