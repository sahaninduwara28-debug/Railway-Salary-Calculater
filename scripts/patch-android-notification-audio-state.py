#!/usr/bin/env python3
"""Expose read-only Android notification audio/interrupt state from Capacitor LocalNotifications."""
from pathlib import Path
import json
import re

PLUGIN_RELATIVE = Path("node_modules/@capacitor/local-notifications/android/src/main/java/com/capacitorjs/plugins/localnotifications/LocalNotificationsPlugin.java")
PACKAGE_RELATIVE = Path("node_modules/@capacitor/local-notifications/package.json")
IMPORT = "import android.media.AudioManager;"
IMPORT_ANCHOR = "import android.content.Intent;\n"
NEEDLE = "    @PluginMethod\n    public void createChannel(PluginCall call) {"
MARKER = "public void getNotificationAudioState(PluginCall call)"
METHOD = """    /**
     * Read-only notification audio diagnostics. Does not change device settings.
     */
    @PluginMethod
    public void getNotificationAudioState(PluginCall call) {
        try {
            AudioManager audioManager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (audioManager == null) {
                call.reject("Android AudioManager is unavailable.");
                return;
            }
            JSObject result = new JSObject();
            int notificationVolume = audioManager.getStreamVolume(AudioManager.STREAM_NOTIFICATION);
            result.put("notificationVolume", notificationVolume);
            result.put("notificationMaxVolume", audioManager.getStreamMaxVolume(AudioManager.STREAM_NOTIFICATION));
            result.put("notificationMuted", Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                ? audioManager.isStreamMute(AudioManager.STREAM_NOTIFICATION) : notificationVolume == 0);
            result.put("ringVolume", audioManager.getStreamVolume(AudioManager.STREAM_RING));
            result.put("ringMaxVolume", audioManager.getStreamMaxVolume(AudioManager.STREAM_RING));
            result.put("musicVolume", audioManager.getStreamVolume(AudioManager.STREAM_MUSIC));
            result.put("musicMaxVolume", audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
            result.put("ringerMode", audioManager.getRingerMode());
            result.put("notificationsEnabled", notificationManager.areNotificationsEnabled());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    result.put("interruptionFilter", notificationManager.getCurrentInterruptionFilter());
                } catch (SecurityException error) {
                    result.put("interruptionFilter", -1);
                    result.put("interruptionFilterError", "SecurityException");
                }
                try {
                    result.put("notificationPolicyAccessGranted", notificationManager.isNotificationPolicyAccessGranted());
                } catch (SecurityException error) {
                    result.put("notificationPolicyAccessGranted", false);
                }
            } else {
                result.put("interruptionFilter", -1);
                result.put("notificationPolicyAccessGranted", false);
            }
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not read Android notification audio state: " + error.getMessage());
        }
    }

""" + NEEDLE + """
"""

def patch_plugin(root: Path) -> bool:
    metadata_path = root / PACKAGE_RELATIVE
    plugin_path = root / PLUGIN_RELATIVE
    if not metadata_path.is_file() or not plugin_path.is_file():
        raise SystemExit("ERROR: Capacitor Local Notifications 7.0.7 source was not found.")
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    version = str(metadata.get("version", ""))
    if not re.fullmatch(r"7\\.0\\.7", version):
        raise SystemExit(f"ERROR: Audio-state patch is reviewed for plugin 7.0.7 only; found {version!r}.")
    source = plugin_path.read_text(encoding="utf-8")
    if MARKER in source:
        return False
    if source.count(NEEDLE) != 1:
        raise SystemExit("ERROR: LocalNotificationsPlugin source differs from reviewed 7.0.7; refusing to patch.")
    if IMPORT not in source:
        if IMPORT_ANCHOR not in source:
            raise SystemExit("ERROR: Could not locate Android imports in LocalNotificationsPlugin.")
        source = source.replace(IMPORT_ANCHOR, IMPORT_ANCHOR + IMPORT + "\\n", 1)
    source = source.replace(NEEDLE, METHOD, 1)
    plugin_path.write_text(source, encoding="utf-8")
    return True

if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    changed = patch_plugin(root)
    print("Installed read-only Android notification audio diagnostics." if changed else "Android notification audio diagnostics already installed.")
