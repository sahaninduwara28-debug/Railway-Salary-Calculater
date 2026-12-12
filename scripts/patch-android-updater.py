#!/usr/bin/env python3
"""Install the Salary Pro verified in-app APK updater into the generated Capacitor Android project."""
from pathlib import Path
import re
import sys

PLUGIN_CLASS = "SalaryProUpdaterPlugin"
PLUGIN_NAME = "SalaryProUpdater"

PLUGIN_SOURCE = r"""package __PACKAGE__;

import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.InputStream;
import java.security.MessageDigest;
import java.util.Locale;

@CapacitorPlugin(name = "SalaryProUpdater")
public class SalaryProUpdaterPlugin extends Plugin {
    private DownloadManager downloadManager;
    private long activeDownloadId = -1L;
    private String expectedSha256 = "";
    private Uri verifiedApkUri;
    private BroadcastReceiver downloadReceiver;

    @Override
    public void load() {
        downloadManager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
    }

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        JSObject result = new JSObject();
        boolean allowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.O
            || getContext().getPackageManager().canRequestPackageInstalls();
        result.put("allowed", allowed);
        call.resolve(result);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            call.resolve();
            return;
        }
        try {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not open Android's install permission settings.", error);
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String url = call.getString("url");
        String sha256 = call.getString("sha256");
        String fileName = call.getString("filename", "salary-pro-update.apk");
        String version = call.getString("version");

        if (url == null || !isTrustedReleaseUrl(url)) {
            call.reject("The update URL is not a trusted HTTPS GitHub release URL.");
            return;
        }
        if (sha256 == null || !sha256.matches("(?i)^[a-f0-9]{64}$")) {
            call.reject("A valid SHA-256 checksum is required before an in-app update can start.");
            return;
        }
        if (fileName == null || !fileName.matches("(?i)^[a-z0-9._-]{1,100}\\.apk$")) {
            call.reject("The APK filename is invalid.");
            return;
        }
        if (version == null || !version.matches("^[0-9]+\\.[0-9]+\\.[0-9]+(?:-[0-9A-Za-z.-]+)?$")) {
            call.reject("The update version is invalid.");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            && !getContext().getPackageManager().canRequestPackageInstalls()) {
            call.reject("Allow Salary Pro to install app updates in Android Settings, then try again.");
            return;
        }
        if (downloadManager == null) {
            call.reject("Android Download Manager is unavailable on this device.");
            return;
        }

        try {
            if (activeDownloadId != -1L) {
                downloadManager.remove(activeDownloadId);
                unregisterDownloadReceiver();
            }
            expectedSha256 = sha256.toLowerCase(Locale.ROOT);
            verifiedApkUri = null;

            android.content.SharedPreferences preferences = getContext().getSharedPreferences("SalaryProUpdater", Context.MODE_PRIVATE);
            long cachedDownloadId = preferences.getLong("verifiedDownloadId", -1L);
            String cachedSha256 = preferences.getString("verifiedSha256", "");
            String cachedVersion = preferences.getString("verifiedVersion", "");
            if (cachedDownloadId > 0L && expectedSha256.equalsIgnoreCase(cachedSha256) && version.equals(cachedVersion)) {
                Uri cachedUri = downloadManager.getUriForDownloadedFile(cachedDownloadId);
                if (cachedUri != null) {
                    verifiedApkUri = cachedUri;
                    JSObject ready = new JSObject();
                    ready.put("downloadId", cachedDownloadId);
                    ready.put("verified", true);
                    ready.put("sha256", cachedSha256);
                    notifyListeners("updateDownloadVerified", ready);
                    call.resolve(ready);
                    try {
                        launchPackageInstaller(cachedUri);
                    } catch (Exception launchError) {
                        JSObject launchFailure = new JSObject();
                        launchFailure.put("message", safeMessage(launchError));
                        notifyListeners("updateInstallerLaunchFailed", launchFailure);
                    }
                    return;
                }
            }
            preferences.edit().remove("verifiedDownloadId").remove("verifiedSha256").remove("verifiedVersion")
                .putString("requestedVersion", version).apply();

            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("Salary Pro Update");
            request.setDescription("Downloading and verifying the official Salary Pro APK.");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(false);
            request.setDestinationInExternalFilesDir(
                getContext(), Environment.DIRECTORY_DOWNLOADS, fileName
            );

            registerDownloadReceiver();
            activeDownloadId = downloadManager.enqueue(request);

            JSObject result = new JSObject();
            result.put("downloadId", activeDownloadId);
            result.put("status", "downloading");
            call.resolve(result);
            notifyListeners("updateDownloadStarted", result);
        } catch (Exception error) {
            unregisterDownloadReceiver();
            activeDownloadId = -1L;
            call.reject("Could not start the Salary Pro update download: " + safeMessage(error), error);
        }
    }

    @PluginMethod
    public void installDownloadedUpdate(PluginCall call) {
        if (verifiedApkUri == null && downloadManager != null) {
            android.content.SharedPreferences preferences = getContext().getSharedPreferences("SalaryProUpdater", Context.MODE_PRIVATE);
            long savedId = preferences.getLong("verifiedDownloadId", -1L);
            String savedSha = preferences.getString("verifiedSha256", "");
            if (savedId > 0L && savedSha.matches("(?i)^[a-f0-9]{64}$")) {
                verifiedApkUri = downloadManager.getUriForDownloadedFile(savedId);
            }
        }
        if (verifiedApkUri == null) {
            call.reject("There is no verified Salary Pro APK ready to install.");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            && !getContext().getPackageManager().canRequestPackageInstalls()) {
            call.reject("Allow Salary Pro to install app updates in Android Settings first.");
            return;
        }
        try {
            launchPackageInstaller(verifiedApkUri);
            call.resolve();
        } catch (Exception error) {
            call.reject("Android could not open the package installer: " + safeMessage(error), error);
        }
    }

    private boolean isTrustedReleaseUrl(String value) {
        try {
            Uri uri = Uri.parse(value);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            return "https".equalsIgnoreCase(scheme)
                && host != null
                && ("github.com".equalsIgnoreCase(host) || "release-assets.githubusercontent.com".equalsIgnoreCase(host));
        } catch (Exception ignored) {
            return false;
        }
    }

    private void registerDownloadReceiver() {
        unregisterDownloadReceiver();
        downloadReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (!DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) return;
                long completedId = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
                if (completedId != activeDownloadId) return;
                handleDownloadComplete(completedId);
            }
        };
        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) {
            // DownloadManager is a separate privileged system app. Android requires EXPORTED to receive its completion broadcast.
            // The handler still matches our exact DownloadManager ID and independently verifies SHA-256 before enabling install.
            getContext().registerReceiver(downloadReceiver, filter, Context.RECEIVER_EXPORTED);
        } else {
            getContext().registerReceiver(downloadReceiver, filter);
        }
    }

    private void unregisterDownloadReceiver() {
        if (downloadReceiver == null) return;
        try {
            getContext().unregisterReceiver(downloadReceiver);
        } catch (Exception ignored) {
        }
        downloadReceiver = null;
    }

    private void handleDownloadComplete(long downloadId) {
        DownloadManager.Query query = new DownloadManager.Query().setFilterById(downloadId);
        Cursor cursor = null;
        boolean terminalStatus = false;
        try {
            cursor = downloadManager.query(query);
            // Ignore forged or unrelated broadcasts. Keep listening until our own download reaches a terminal state.
            if (cursor == null || !cursor.moveToFirst()) return;
            int statusColumn = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
            if (statusColumn < 0) {
                terminalStatus = true;
                notifyDownloadError("Android could not read the completed APK download status.");
                return;
            }
            int downloadStatus = cursor.getInt(statusColumn);
            if (downloadStatus != DownloadManager.STATUS_SUCCESSFUL
                && downloadStatus != DownloadManager.STATUS_FAILED) {
                return;
            }
            terminalStatus = true;
            if (downloadStatus == DownloadManager.STATUS_FAILED) {
                int reasonColumn = cursor.getColumnIndex(DownloadManager.COLUMN_REASON);
                String reason = reasonColumn >= 0 ? String.valueOf(cursor.getInt(reasonColumn)) : "unknown";
                notifyDownloadError("The APK download did not complete successfully (reason " + reason + ").");
                return;
            }
            Uri apkUri = downloadManager.getUriForDownloadedFile(downloadId);
            if (apkUri == null) {
                notifyDownloadError("Android did not provide the downloaded APK file.");
                return;
            }
            String actualSha256 = calculateSha256(apkUri);
            if (!expectedSha256.equalsIgnoreCase(actualSha256)) {
                downloadManager.remove(downloadId);
                notifyDownloadError("The downloaded APK failed its SHA-256 integrity check. It was deleted.");
                return;
            }

            verifiedApkUri = apkUri;
            android.content.SharedPreferences preferences = getContext().getSharedPreferences("SalaryProUpdater", Context.MODE_PRIVATE);
            preferences.edit()
                .putLong("verifiedDownloadId", downloadId)
                .putString("verifiedSha256", actualSha256)
                .putString("verifiedVersion", preferences.getString("requestedVersion", ""))
                .apply();
            JSObject result = new JSObject();
            result.put("downloadId", downloadId);
            result.put("verified", true);
            result.put("sha256", actualSha256);
            notifyListeners("updateDownloadVerified", result);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getContext().getPackageManager().canRequestPackageInstalls()) {
                notifyListeners("installPermissionRequired", new JSObject());
            }
            // Do not launch an Activity from a background BroadcastReceiver.
            // The verified UI exposes Continue Installation so the user explicitly opens the Android installer.
        } catch (Exception error) {
            terminalStatus = true;
            notifyDownloadError("The APK could not be verified or opened: " + safeMessage(error));
        } finally {
            if (cursor != null) cursor.close();
            if (terminalStatus) {
                unregisterDownloadReceiver();
                activeDownloadId = -1L;
            }
        }
    }

    private String calculateSha256(Uri uri) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream input = getContext().getContentResolver().openInputStream(uri)) {
            if (input == null) throw new IllegalStateException("Could not read the downloaded APK.");
            byte[] buffer = new byte[8192];
            int read;
            while ((read = input.read(buffer)) != -1) digest.update(buffer, 0, read);
        }
        byte[] bytes = digest.digest();
        StringBuilder output = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) output.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        return output.toString();
    }

    private void launchPackageInstaller(Uri apkUri) throws Exception {
        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getActivity().startActivity(installIntent);
    }

    private void notifyDownloadError(String message) {
        getContext().getSharedPreferences("SalaryProUpdater", Context.MODE_PRIVATE).edit()
            .remove("verifiedDownloadId").remove("verifiedSha256").remove("verifiedVersion").apply();
        JSObject result = new JSObject();
        result.put("message", message);
        notifyListeners("updateDownloadFailed", result);
    }

    private String safeMessage(Exception error) {
        String message = error == null ? null : error.getMessage();
        return message == null || message.trim().isEmpty()
            ? "Unknown Android error."
            : message;
    }
}
"""

def patch_manifest(path: Path) -> bool:
    if not path.is_file():
        raise RuntimeError(f"Android manifest not found: {path}")
    source = path.read_text(encoding="utf-8")
    permission = 'android.permission.REQUEST_INSTALL_PACKAGES'
    tag = f'<uses-permission android:name="{permission}" />'
    if permission in source:
        return False
    marker = '<application'
    if marker not in source:
        raise RuntimeError("Could not locate application tag in AndroidManifest.xml.")
    source = source.replace(marker, tag + "\n    " + marker, 1)
    path.write_text(source, encoding="utf-8")
    return True

def patch_main_activity(path: Path) -> bool:
    if not path.is_file():
        raise RuntimeError(f"MainActivity.java not found: {path}")
    source = path.read_text(encoding="utf-8")
    package_match = re.search(r"(?m)^\s*package\s+([A-Za-z0-9_.]+)\s*;", source)
    if not package_match:
        raise RuntimeError("Could not detect Android package name.")
    plugin_file = path.parent / f"{PLUGIN_CLASS}.java"
    generated = PLUGIN_SOURCE.replace("__PACKAGE__", package_match.group(1))
    if plugin_file.exists():
        current = plugin_file.read_text(encoding="utf-8")
        if current != generated:
            plugin_file.write_text(generated, encoding="utf-8")
    else:
        plugin_file.write_text(generated, encoding="utf-8")

    registration = f"registerPlugin({PLUGIN_CLASS}.class);"
    if registration in source:
        return False
    super_match = re.search(r"(?m)^(\s*)super\.onCreate\(savedInstanceState\);", source)
    if super_match:
        indent = super_match.group(1)
        source = source[:super_match.start()] + (
            f"{indent}{registration}\n{indent}super.onCreate(savedInstanceState);"
        ) + source[super_match.end():]
    else:
        class_match = re.search(r"(?m)(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)", source)
        if not class_match:
            raise RuntimeError("Could not locate standard Capacitor BridgeActivity MainActivity.")
        if "import android.os.Bundle;" not in source:
            source = source[:package_match.end()] + "\n\nimport android.os.Bundle;" + source[package_match.end():]
            class_match = re.search(r"(?m)(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)", source)
        source = source.replace(
            class_match.group(1),
            class_match.group(1) + "\n"
            "    @Override\n"
            "    public void onCreate(Bundle savedInstanceState) {\n"
            f"        {registration}\n"
            "        super.onCreate(savedInstanceState);\n"
            "    }\n",
            1,
        )
    path.write_text(source, encoding="utf-8")
    return True

def patch_project(root: Path) -> tuple[bool, bool]:
    root = Path(root)
    java_root = root / "android" / "app" / "src" / "main" / "java"
    main_files = list(java_root.rglob("MainActivity.java")) if java_root.exists() else []
    if len(main_files) != 1:
        raise RuntimeError(f"Expected exactly one generated MainActivity.java, found {len(main_files)}.")
    manifest = root / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
    manifest_changed = patch_manifest(manifest)
    activity_changed = patch_main_activity(main_files[0])
    return manifest_changed, activity_changed

if __name__ == "__main__":
    try:
        changed = patch_project(Path(__file__).resolve().parents[1])
    except Exception as error:
        print(f"ERROR: Could not install Salary Pro updater: {error}", file=sys.stderr)
        raise SystemExit(1)
    print("Salary Pro native updater manifest permission: " + ("added" if changed[0] else "already present"))
    print("Salary Pro native updater bridge: " + ("installed" if changed[1] else "already registered"))
    print("PASS: APK download is restricted to trusted HTTPS GitHub release hosts and SHA-256 verified before installation.")
