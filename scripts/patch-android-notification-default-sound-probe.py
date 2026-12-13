#!/usr/bin/env python3
"""Support explicit Android system-default sound selection for notification channels."""
from pathlib import Path
import json
import re

PLUGIN_RELATIVE = Path(
    "node_modules/@capacitor/local-notifications/android/src/main/java/"
    "com/capacitorjs/plugins/localnotifications/NotificationChannelManager.java"
)
PACKAGE_RELATIVE = Path("node_modules/@capacitor/local-notifications/package.json")
SENTINEL = "__salarypro_android_default_notification_sound__"
IMPORT = "import android.provider.Settings;"
OLD = '''            String sound = channel.getString(CHANNEL_SOUND, null);
            if (sound != null && !sound.isEmpty()) {
                if (sound.contains(".")) {
                    sound = sound.substring(0, sound.lastIndexOf('.'));
                }
                AudioAttributes audioAttributes = new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .build();
                Uri soundUri = Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/raw/" + sound);
                notificationChannel.setSound(soundUri, audioAttributes);
            }'''
NEW = '''            String sound = channel.getString(CHANNEL_SOUND, null);
            if ("__salarypro_android_default_notification_sound__".equals(sound)) {
                // Use Android's current system default notification sound for this explicit channel request.
                AudioAttributes audioAttributes = new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .build();
                notificationChannel.setSound(Settings.System.DEFAULT_NOTIFICATION_URI, audioAttributes);
            } else if (sound != null && !sound.isEmpty()) {
                if (sound.contains(".")) {
                    sound = sound.substring(0, sound.lastIndexOf('.'));
                }
                AudioAttributes audioAttributes = new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .build();
                Uri soundUri = Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/raw/" + sound);
                notificationChannel.setSound(soundUri, audioAttributes);
            }'''

def patch_plugin(root: Path) -> bool:
    metadata_path = root / PACKAGE_RELATIVE
    plugin_path = root / PLUGIN_RELATIVE
    if not metadata_path.is_file() or not plugin_path.is_file():
        raise SystemExit("ERROR: Capacitor Local Notifications 7.0.7 channel manager source was not found.")
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    version = str(metadata.get("version", ""))
    if not re.fullmatch(r"7\.0\.7", version):
        raise SystemExit(f"ERROR: Default-sound probe is reviewed for plugin 7.0.7 only; found {version!r}.")

    source = plugin_path.read_text(encoding="utf-8")
    if SENTINEL in source:
        return False
    if source.count(OLD) != 1:
        raise SystemExit("ERROR: NotificationChannelManager source differs from reviewed 7.0.7; refusing to patch.")
    if IMPORT not in source:
        package_end = "import android.graphics.Color;\n"
        if package_end not in source:
            raise SystemExit("ERROR: Could not locate the Android imports for the reviewed patch.")
        source = source.replace(package_end, package_end + IMPORT + "\n", 1)
    source = source.replace(OLD, NEW, 1)
    plugin_path.write_text(source, encoding="utf-8")
    return True

if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    changed = patch_plugin(root)
    print("Installed Android system-default sound channel support." if changed else "System-default sound channel support already installed.")
