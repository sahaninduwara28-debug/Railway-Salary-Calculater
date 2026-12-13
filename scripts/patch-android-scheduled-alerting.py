#!/usr/bin/env python3
"""Allow scheduled Capacitor notifications to alert on every scheduled delivery."""
from pathlib import Path
import json
import re

PLUGIN_RELATIVE = Path(
    "node_modules/@capacitor/local-notifications/android/src/main/java/"
    "com/capacitorjs/plugins/localnotifications/LocalNotificationManager.java"
)
PACKAGE_RELATIVE = Path("node_modules/@capacitor/local-notifications/package.json")
OLD = "mBuilder.setOnlyAlertOnce(true);"
NEW = "mBuilder.setOnlyAlertOnce(!localNotification.isScheduled());"

def patch_plugin(root: Path) -> bool:
    metadata_path = root / PACKAGE_RELATIVE
    plugin_path = root / PLUGIN_RELATIVE
    if not metadata_path.is_file() or not plugin_path.is_file():
        raise SystemExit("ERROR: Capacitor Local Notifications 7.0.7 source was not found after npm install.")
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    version = str(metadata.get("version", ""))
    if not re.fullmatch(r"7\\.0\\.7", version):
        raise SystemExit(f"ERROR: Scheduled alert patch reviewed for plugin 7.0.7 only; found {version!r}.")

    source = plugin_path.read_text(encoding="utf-8")
    if NEW in source:
        return False
    if source.count(OLD) != 1:
        raise SystemExit("ERROR: Expected one reviewed setOnlyAlertOnce(true) call; refusing to patch unknown source.")
    plugin_path.write_text(source.replace(OLD, NEW, 1), encoding="utf-8")
    return True

if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    changed = patch_plugin(root)
    print("Scheduled notifications will alert on each delivery; immediate notification behavior is unchanged." if changed else "Scheduled alert patch already installed.")
