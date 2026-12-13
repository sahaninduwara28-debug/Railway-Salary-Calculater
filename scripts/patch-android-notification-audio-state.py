#!/usr/bin/env python3
"""Add read-only notification-channel diagnostics and a gated direct audio preview."""
from pathlib import Path
import json
import re

PLUGIN_RELATIVE = Path("node_modules/@capacitor/local-notifications/android/src/main/java/com/capacitorjs/plugins/localnotifications/LocalNotificationsPlugin.java")
PACKAGE_RELATIVE = Path("node_modules/@capacitor/local-notifications/package.json")
NEEDLE = "    @PluginMethod\n    public void createChannel(PluginCall call) {"
IMPORTS = {
    "import android.media.AudioManager;": "import android.content.Intent;\n",
    "import android.media.AudioAttributes;": "import android.media.AudioManager;\n",
    "import android.media.MediaPlayer;": "import android.media.AudioAttributes;\n",
    "import android.app.NotificationChannel;": "import android.app.NotificationManager;\n",
    "import android.content.res.AssetFileDescriptor;": "import android.content.Context;\n",
}
AUDIO_MARKER = "public void getNotificationAudioState(PluginCall call)"
PREVIEW_MARKER = "public void playSalaryProNotificationSoundPreview(PluginCall call)"

AUDIO_METHOD = """    /**
     * Read-only device audio and notification-channel diagnostics.
     * This method never changes volume, ringer mode, DND, or channel settings.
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

            String requestedChannelId = call.getString("channelId");
            result.put("requestedChannelId", requestedChannelId == null ? "" : requestedChannelId);
            if (requestedChannelId != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = notificationManager.getNotificationChannel(requestedChannelId);
                result.put("channelFound", channel != null);
                if (channel != null) {
                    result.put("channelImportance", channel.getImportance());
                    result.put("channelSoundUri", channel.getSound() == null ? "" : channel.getSound().toString());
                    result.put("channelVibrationEnabled", channel.shouldVibrate());

                    AudioAttributes attributes = channel.getAudioAttributes();
                    if (attributes != null) {
                        result.put("channelAudioUsage", attributes.getUsage());
                        result.put("channelAudioContentType", attributes.getContentType());
                        result.put("channelAudioFlags", attributes.getFlags());
                    } else {
                        result.put("channelAudioAttributesAvailable", false);
                    }

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        result.put("channelUserSetImportance", channel.hasUserSetImportance());
                    } else {
                        result.put("channelUserSetImportance", -1);
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        result.put("channelUserSetSound", channel.hasUserSetSound());
                    } else {
                        result.put("channelUserSetSound", -1);
                    }

                    Uri channelSound = channel.getSound();
                    if (channelSound != null) {
                        try (AssetFileDescriptor descriptor = getContext().getContentResolver().openAssetFileDescriptor(channelSound, "r")) {
                            result.put("channelSoundResourceReadable", descriptor != null);
                        } catch (Exception soundError) {
                            result.put("channelSoundResourceReadable", false);
                            result.put("channelSoundResourceError", soundError.getClass().getSimpleName());
                        }
                    } else {
                        result.put("channelSoundResourceReadable", false);
                    }
                }
            }
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not read Android notification audio state: " + error.getMessage());
        }
    }

"""

PREVIEW_METHOD = """    /**
     * Play the bundled Salary Pro chime directly on Android's notification audio usage.
     * This is a diagnostic preview only; it does not post a notification or bypass
     * notification volume, silent/vibrate mode, or Do Not Disturb.
     */
    @PluginMethod
    public void playSalaryProNotificationSoundPreview(PluginCall call) {
        MediaPlayer player = null;
        try {
            AudioManager audioManager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (audioManager == null) {
                call.reject("Android AudioManager is unavailable.");
                return;
            }
            if (!notificationManager.areNotificationsEnabled()) {
                call.reject("Salary Pro notifications are disabled in Android Settings.");
                return;
            }
            if (audioManager.getStreamVolume(AudioManager.STREAM_NOTIFICATION) <= 0 ||
                audioManager.isStreamMute(AudioManager.STREAM_NOTIFICATION)) {
                call.reject("Android notification volume is muted or set to zero.");
                return;
            }
            if (audioManager.getRingerMode() != AudioManager.RINGER_MODE_NORMAL) {
                call.reject("Set the phone's ringer mode to Normal before running this sound preview.");
                return;
            }
            boolean dndStatusKnown = false;
            boolean dndActive = false;
            boolean notificationPolicyAccessGranted = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                // getCurrentInterruptionFilter() is protected by ACCESS_NOTIFICATION_POLICY.
                // Do not let a missing optional policy-access grant block the audio diagnostic.
                try {
                    notificationPolicyAccessGranted = notificationManager.isNotificationPolicyAccessGranted();
                    if (notificationPolicyAccessGranted) {
                        dndStatusKnown = true;
                        dndActive = notificationManager.getCurrentInterruptionFilter() != NotificationManager.INTERRUPTION_FILTER_ALL;
                    }
                } catch (SecurityException ignored) {
                    dndStatusKnown = false;
                    dndActive = false;
                }
            }
            if (dndActive) {
                call.reject("Do Not Disturb is active. Turn it off before running this sound preview.");
                return;
            }

            int soundResourceId = getContext().getResources().getIdentifier(
                "salarypro_notification_chime", "raw", getContext().getPackageName()
            );
            if (soundResourceId == 0) {
                call.reject("The bundled Salary Pro notification sound resource is missing from this APK.");
                return;
            }

            AudioAttributes attributes = new AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .build();
            player = MediaPlayer.create(getContext(), soundResourceId, attributes, 0);
            if (player == null) {
                call.reject("Android could not open the bundled Salary Pro notification sound.");
                return;
            }
            final MediaPlayer activePlayer = player;
            activePlayer.setOnCompletionListener(completed -> completed.release());
            activePlayer.setOnErrorListener((failed, what, extra) -> {
                failed.release();
                return true;
            });
            activePlayer.start();

            JSObject result = new JSObject();
            result.put("started", true);
            result.put("soundResource", "salarypro_notification_chime");
            result.put("audioUsage", attributes.getUsage());
            result.put("audioContentType", attributes.getContentType());
            result.put("notificationVolume", audioManager.getStreamVolume(AudioManager.STREAM_NOTIFICATION));
            result.put("notificationMaxVolume", audioManager.getStreamMaxVolume(AudioManager.STREAM_NOTIFICATION));
            result.put("notificationPolicyAccessGranted", notificationPolicyAccessGranted);
            result.put("dndStatusKnown", dndStatusKnown);
            result.put("dndActive", dndActive);
            call.resolve(result);
        } catch (Exception error) {
            if (player != null) {
                try { player.release(); } catch (Exception ignored) {}
            }
            call.reject("Could not play Salary Pro notification sound preview: " + error.getMessage());
        }
    }

"""

def patch_plugin(root: Path) -> bool:
    metadata_path = root / PACKAGE_RELATIVE
    plugin_path = root / PLUGIN_RELATIVE
    if not metadata_path.is_file() or not plugin_path.is_file():
        raise SystemExit("ERROR: Capacitor Local Notifications 7.0.7 source was not found.")
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    version = str(metadata.get("version", ""))
    if not re.fullmatch(r"7\.0\.7", version):
        raise SystemExit(f"ERROR: Audio probe patch is reviewed for plugin 7.0.7 only; found {version!r}.")

    source = plugin_path.read_text(encoding="utf-8")
    if NEEDLE not in source and (AUDIO_MARKER not in source or PREVIEW_MARKER not in source):
        raise SystemExit("ERROR: LocalNotificationsPlugin source differs from reviewed 7.0.7; refusing to patch.")

    changed = False
    for import_line, anchor in IMPORTS.items():
        if import_line not in source:
            if anchor not in source:
                raise SystemExit(f"ERROR: Could not locate import anchor for {import_line}")
            source = source.replace(anchor, anchor + import_line + "\n", 1)
            changed = True

    if AUDIO_MARKER not in source:
        if source.count(NEEDLE) != 1:
            raise SystemExit("ERROR: Could not find the reviewed createChannel insertion point for audio diagnostics.")
        source = source.replace(NEEDLE, AUDIO_METHOD + NEEDLE, 1)
        changed = True

    if PREVIEW_MARKER not in source:
        if source.count(NEEDLE) != 1:
            raise SystemExit("ERROR: Could not find the reviewed createChannel insertion point for sound preview.")
        source = source.replace(NEEDLE, PREVIEW_METHOD + NEEDLE, 1)
        changed = True

    if changed:
        plugin_path.write_text(source, encoding="utf-8")
    return changed

if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    changed = patch_plugin(root)
    print("Installed Android channel-audio diagnostics and gated direct sound preview." if changed else "Android sound diagnostics already installed.")
