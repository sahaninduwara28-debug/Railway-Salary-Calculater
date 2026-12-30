#!/usr/bin/env python3
"""Install the privacy-limited Salary Pro bank notification listener bridge."""
from pathlib import Path
import re
import sys

PLUGIN_CLASS = "SalaryProBankNotificationAccessPlugin"
PLUGIN_NAME = "SalaryProBankNotificationAccess"
SERVICE_CLASS = "SalaryProBankNotificationListener"

PLUGIN_SOURCE = r"""package __PACKAGE__;

import android.content.ComponentName;
import android.content.Intent;
import android.provider.Settings;
import android.text.TextUtils;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "SalaryProBankNotificationAccess")
public class SalaryProBankNotificationAccessPlugin extends Plugin {
    private static final String PREFS = "salary_pro_bank_notification_settings";
    private static final String KEY_ENABLED = "monitoring_enabled";
    private static final String KEY_CANDIDATES = "credit_candidates";

    @PluginMethod
    public void hasAccess(PluginCall call) {
        String enabledListeners = Settings.Secure.getString(
            getContext().getContentResolver(),
            "enabled_notification_listeners"
        );
        String expected = new ComponentName(
            getContext(),
            SalaryProBankNotificationListener.class
        ).flattenToString();
        boolean granted = false;
        if (!TextUtils.isEmpty(enabledListeners)) {
            for (String component : enabledListeners.split(":")) {
                if (expected.equalsIgnoreCase(component)) {
                    granted = true;
                    break;
                }
            }
        }
        JSObject result = new JSObject();
        result.put("granted", granted);
        call.resolve(result);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not open Android Notification Access settings.");
        }
    }

    @PluginMethod
    public void setMonitoringEnabled(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (enabled == null) {
            call.reject("The enabled setting is required.");
            return;
        }
        getContext().getSharedPreferences(PREFS, 0)
            .edit()
            .putBoolean(KEY_ENABLED, enabled.booleanValue())
            .apply();
        JSObject result = new JSObject();
        result.put("enabled", enabled.booleanValue());
        call.resolve(result);
    }

    @PluginMethod
    public void getMonitoringEnabled(PluginCall call) {
        boolean enabled = getContext().getSharedPreferences(PREFS, 0)
            .getBoolean(KEY_ENABLED, false);
        JSObject result = new JSObject();
        result.put("enabled", enabled);
        call.resolve(result);
    }

    @PluginMethod
    public void getCandidates(PluginCall call) {
        String stored = getContext().getSharedPreferences(PREFS, 0)
            .getString(KEY_CANDIDATES, "[]");
        try {
            JSObject result = new JSObject();
            result.put("candidates", new JSArray(new JSONArray(stored)));
            call.resolve(result);
        } catch (Exception error) {
            JSObject result = new JSObject();
            result.put("candidates", new JSArray());
            call.resolve(result);
        }
    }

    @PluginMethod
    public void clearCandidate(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.trim().isEmpty()) {
            call.reject("Candidate ID is required.");
            return;
        }
        updateCandidates(call, id);
    }

    @PluginMethod
    public void clearAllCandidates(PluginCall call) {
        getContext().getSharedPreferences(PREFS, 0)
            .edit()
            .putString(KEY_CANDIDATES, "[]")
            .apply();
        call.resolve();
    }

    private void updateCandidates(PluginCall call, String removeId) {
        try {
            String stored = getContext().getSharedPreferences(PREFS, 0)
                .getString(KEY_CANDIDATES, "[]");
            JSONArray old = new JSONArray(stored);
            JSONArray next = new JSONArray();
            for (int i = 0; i < old.length(); i++) {
                JSONObject item = old.optJSONObject(i);
                if (item != null && !removeId.equals(item.optString("id"))) {
                    next.put(item);
                }
            }
            getContext().getSharedPreferences(PREFS, 0)
                .edit()
                .putString(KEY_CANDIDATES, next.toString())
                .apply();
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not update local bank credit candidates.");
        }
    }
}
""".replace("__PACKAGE__", "__PACKAGE__")

SERVICE_SOURCE = r"""package __PACKAGE__;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.Normalizer;
import java.util.Locale;

public class SalaryProBankNotificationListener extends NotificationListenerService {
    private static final String PREFS = "salary_pro_bank_notification_settings";
    private static final String KEY_ENABLED = "monitoring_enabled";
    private static final String KEY_CANDIDATES = "credit_candidates";
    private static final String CHANNEL_ID = "salarypro_possible_salary_credit";
    private static final int USER_NOTIFICATION_ID = 91872;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getPackageName() == null) return;
        if (!getSharedPreferences(PREFS, 0).getBoolean(KEY_ENABLED, false)) return;

        String bankCode = bankCodeFor(sbn.getPackageName());
        if (bankCode == null) return;

        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) return;

        Bundle extras = notification.extras;
        StringBuilder transientText = new StringBuilder();
        append(transientText, extras.getCharSequence(Notification.EXTRA_TITLE));
        append(transientText, extras.getCharSequence(Notification.EXTRA_TEXT));
        append(transientText, extras.getCharSequence(Notification.EXTRA_BIG_TEXT));
        append(transientText, extras.getCharSequence(Notification.EXTRA_SUB_TEXT));

        String text = Normalizer.normalize(
            transientText.toString(),
            Normalizer.Form.NFKC
        ).toLowerCase(Locale.ROOT);

        // Ignore clear outgoing/debit notifications before looking for incoming credits.
        if (containsAny(text,
            "debited", "debit transaction", "withdrawal", "withdrawn",
            "cash withdrawn", "purchase", "payment sent", "transfer sent",
            "otp", "one time password", "password",
            "අඩු කළ", "හර කළ", "මුදල් ලබාගත්", "ඉවත් කළ")) {
            return;
        }

        boolean possibleCredit = containsAny(text,
            "credited", "credit to", "credit into", "deposit", "deposited",
            "received", "funds received", "incoming transfer", "a/c cr",
            "ac cr", " cr ", "cr:", " cr.", "බැර", "තැන්පත්", "ලැබී ඇත",
            "මුදල් ලැබී");
        if (!possibleCredit) return;

        boolean salaryHint = containsAny(text,
            "salary", "payroll", "wages", "wage credit", "වැටුප්", "වැටුප");

        // Persist only a random-looking ID, bank code, timestamp and salary-word hint.
        // The original notification text, account number, amount and secrets are discarded.
        long postedAt = sbn.getPostTime() > 0 ? sbn.getPostTime() : System.currentTimeMillis();
        String candidateId = bankCode + "_" + postedAt + "_" + sbn.getId();
        try {
            JSONObject candidate = new JSONObject();
            candidate.put("id", candidateId);
            candidate.put("bankCode", bankCode);
            candidate.put("postedAt", postedAt);
            candidate.put("salaryHint", salaryHint);
            saveCandidate(candidate);
        } catch (Exception ignored) {
            return;
        }

        if (salaryHint) showPossibleSalaryNotification();
    }

    private void append(StringBuilder target, CharSequence value) {
        if (value == null) return;
        if (target.length() > 0) target.append(' ');
        target.append(value);
    }

    private boolean containsAny(String value, String... patterns) {
        for (String pattern : patterns) {
            if (value.contains(pattern)) return true;
        }
        return false;
    }

    private String bankCodeFor(String packageName) {
        if ("com.ofss.fcdb.mobile.android.phone.boc.launcher".equals(packageName)) return "BOC";
        if ("com.peoplesbank.retailbanking".equals(packageName)) return "PEOPLES";
        if ("lk.sampath.sampathvishwa".equals(packageName)) return "SAMPATH";
        if ("com.fg.seylan".equals(packageName)) return "SEYLAN";
        if ("com.dfcc.digitalapp".equals(packageName)) return "DFCC";
        return null;
    }

    private void saveCandidate(JSONObject candidate) {
        android.content.SharedPreferences prefs = getSharedPreferences(PREFS, 0);
        JSONArray old;
        try {
            old = new JSONArray(prefs.getString(KEY_CANDIDATES, "[]"));
        } catch (Exception error) {
            old = new JSONArray();
        }

        JSONArray next = new JSONArray();
        next.put(candidate);
        for (int i = 0; i < old.length() && next.length() < 8; i++) {
            JSONObject item = old.optJSONObject(i);
            if (item != null && !candidate.optString("id").equals(item.optString("id"))) {
                next.put(item);
            }
        }
        prefs.edit().putString(KEY_CANDIDATES, next.toString()).apply();
    }

    private void showPossibleSalaryNotification() {
        try {
            NotificationManager manager =
                (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (manager == null) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Possible salary credit",
                    NotificationManager.IMPORTANCE_DEFAULT
                );
                channel.setDescription("A supported bank app displayed a possible salary-related credit. Confirm it in Salary Pro.");
                manager.createNotificationChannel(channel);
            }

            Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
            if (launch == null) return;
            launch.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pending = PendingIntent.getActivity(this, USER_NOTIFICATION_ID, launch, flags);

            int smallIcon = getResources().getIdentifier(
                "ic_stat_salarypro_train", "drawable", getPackageName()
            );
            if (smallIcon == 0) {
                ApplicationInfo info = getApplicationInfo();
                smallIcon = info.icon;
            }

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
            builder.setSmallIcon(smallIcon)
                .setContentTitle("Possible salary credit")
                .setContentText("A supported bank app reported a salary-related credit. Open Salary Pro and confirm it.")
                .setContentIntent(pending)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true);

            manager.notify(USER_NOTIFICATION_ID, builder.build());
        } catch (Exception ignored) {
            // Never log or persist bank notification content.
        }
    }

    public static boolean isEnabled(android.content.Context context) {
        return context.getSharedPreferences(PREFS, 0).getBoolean(KEY_ENABLED, false);
    }

    public static ComponentName component(android.content.Context context) {
        return new ComponentName(context, SalaryProBankNotificationListener.class);
    }
}
""".replace("__PACKAGE__", "__PACKAGE__")

def patch_main_activity(path: Path, package_name: str) -> bool:
    source = path.read_text(encoding="utf-8")
    registration = f"registerPlugin({PLUGIN_CLASS}.class);"
    plugin_source = PLUGIN_SOURCE.replace("__PACKAGE__", package_name)
    service_source = SERVICE_SOURCE.replace("__PACKAGE__", package_name)
    plugin_file = path.parent / f"{PLUGIN_CLASS}.java"
    service_file = path.parent / f"{SERVICE_CLASS}.java"
    changed = False

    for file_path, content in ((plugin_file, plugin_source), (service_file, service_source)):
        if not file_path.exists() or file_path.read_text(encoding="utf-8") != content:
            file_path.write_text(content, encoding="utf-8")
            changed = True

    if registration in source:
        return changed

    super_call = re.search(r"(?m)^(\s*)super\.onCreate\(savedInstanceState\);", source)
    if super_call:
        indent = super_call.group(1)
        source = source[:super_call.start()] + f"{indent}{registration}\n{indent}super.onCreate(savedInstanceState);" + source[super_call.end():]
    else:
        class_match = re.search(
            r"(?m)(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)",
            source,
        )
        if not class_match:
            raise RuntimeError("Could not locate MainActivity extending BridgeActivity.")
        if "import android.os.Bundle;" not in source:
            package_match = re.search(r"(?m)^\s*package\s+[A-Za-z0-9_.]+\s*;", source)
            if not package_match:
                raise RuntimeError("Could not locate MainActivity package declaration.")
            source = source[:package_match.end()] + "\n\nimport android.os.Bundle;" + source[package_match.end():]
            class_match = re.search(
                r"(?m)(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)",
                source,
            )
        source = source.replace(
            class_match.group(1),
            class_match.group(1)
            + "\n    @Override\n"
            + "    public void onCreate(Bundle savedInstanceState) {\n"
            + f"        {registration}\n"
            + "        super.onCreate(savedInstanceState);\n"
            + "    }\n",
            1,
        )

    path.write_text(source, encoding="utf-8")
    return True

def patch_manifest(path: Path, package_name: str) -> bool:
    source = path.read_text(encoding="utf-8")
    service_name = package_name + "." + SERVICE_CLASS
    if service_name in source or SERVICE_CLASS in source:
        return False
    application_close = source.find("</application>")
    if application_close < 0:
        raise RuntimeError("Could not find </application> in AndroidManifest.xml.")
    declaration = (
        '\n        <service android:name="' + service_name + '"\n'
        '            android:label="Salary Pro Bank Notification Detection"\n'
        '            android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"\n'
        '            android:exported="true">\n'
        '            <intent-filter>\n'
        '                <action android:name="android.service.notification.NotificationListenerService" />\n'
        '            </intent-filter>\n'
        '        </service>\n'
    )
    path.write_text(source[:application_close] + declaration + source[application_close:], encoding="utf-8")
    return True

def patch_android_project(root: Path) -> tuple[bool, bool]:
    root = Path(root)
    java_root = root / "android" / "app" / "src" / "main" / "java"
    main_files = list(java_root.rglob("MainActivity.java")) if java_root.exists() else []
    if len(main_files) != 1:
        raise RuntimeError(
            "Expected exactly one generated MainActivity.java; found "
            + str(len(main_files))
            + ". Run npx cap sync android first."
        )
    main_activity = main_files[0]
    source = main_activity.read_text(encoding="utf-8")
    package_match = re.search(r"(?m)^\s*package\s+([A-Za-z0-9_.]+)\s*;", source)
    if not package_match:
        raise RuntimeError("Could not detect the Android package name from MainActivity.java.")
    package_name = package_match.group(1)
    changed_plugin = patch_main_activity(main_activity, package_name)
    manifest = root / "android" / "app" / "src" / "main" / "AndroidManifest.xml"
    if not manifest.is_file():
        raise RuntimeError("AndroidManifest.xml was not generated by Capacitor.")
    changed_manifest = patch_manifest(manifest, package_name)
    return changed_plugin, changed_manifest

if __name__ == "__main__":
    try:
        root = Path(__file__).resolve().parents[1]
        changed_plugin, changed_manifest = patch_android_project(root)
    except Exception as error:
        print("ERROR: Could not install Salary Pro bank notification access: " + str(error), file=sys.stderr)
        raise SystemExit(1)
    print("Salary Pro bank notification bridge configured.")
    print("Native plugin changed:", changed_plugin, "| NotificationListenerService manifest changed:", changed_manifest)
    print("Only five allow-listed bank app packages are inspected.")
    print("Notification text is used transiently and never persisted or uploaded; no SMS permission is added.")
