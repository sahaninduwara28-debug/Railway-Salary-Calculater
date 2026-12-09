#!/usr/bin/env python3
"""Patch the generated Capacitor Android project with Google Calendar authorization."""
from pathlib import Path
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / "android"
CONFIG = json.loads((ROOT / "capacitor.config.json").read_text(encoding="utf-8"))
EXPECTED_APP_ID = CONFIG.get("appId", "").strip()

main_candidates = list((ANDROID / "app" / "src" / "main" / "java").rglob("MainActivity.java"))
if len(main_candidates) != 1:
    raise SystemExit(
        "ERROR: Expected exactly one generated MainActivity.java; found "
        + str(len(main_candidates))
        + ". Check the Capacitor Android platform generation."
    )

main_activity = main_candidates[0]
main_text = main_activity.read_text(encoding="utf-8")
package_match = re.search(r"(?m)^package\s+([A-Za-z0-9_.]+)\s*;", main_text)
if not package_match:
    raise SystemExit("ERROR: Could not read the Java package from MainActivity.java.")
package_name = package_match.group(1)

if EXPECTED_APP_ID and package_name != EXPECTED_APP_ID:
    print(
        "::warning::MainActivity package "
        + package_name
        + " differs from capacitor.config.json appId "
        + EXPECTED_APP_ID
        + ". Using the generated Java package."
    )

java_dir = main_activity.parent
plugin_source = r'''package __PACKAGE__;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;

import java.util.Collections;
import java.util.List;

@CapacitorPlugin(name = "SalaryProCalendarAuth")
public class SalaryProCalendarAuthPlugin extends Plugin {
    private static final String CALENDAR_READONLY_SCOPE =
        "https://www.googleapis.com/auth/calendar.events.owned.readonly";

    private AuthorizationClient getAuthorizationClient() {
        return Identity.getAuthorizationClient(getActivity());
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        List<Scope> requestedScopes =
            Collections.singletonList(new Scope(CALENDAR_READONLY_SCOPE));

        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(requestedScopes)
            .build();

        getAuthorizationClient().authorize(request)
            .addOnSuccessListener(result -> {
                if (result.hasResolution()) {
                    PendingIntent pendingIntent = result.getPendingIntent();
                    if (pendingIntent == null) {
                        call.reject("Google requested authorization but did not return a permission screen.");
                        return;
                    }

                    Intent intent = new Intent(getContext(), CalendarAuthorizationActivity.class);
                    intent.putExtra(CalendarAuthorizationActivity.EXTRA_PENDING_INTENT, pendingIntent);
                    startActivityForResult(call, intent, "authorizationActivityResult");
                } else {
                    resolveAccessToken(call, result);
                }
            })
            .addOnFailureListener(error ->
                call.reject("Google Calendar authorization failed: " + safeMessage(error))
            );
    }

    @ActivityCallback
    private void authorizationActivityResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }

        if (result.getResultCode() != Activity.RESULT_OK) {
            call.reject("Google Calendar permission was cancelled.");
            return;
        }

        Intent wrapper = result.getData();
        if (wrapper == null) {
            call.reject("Google Calendar authorization returned no result.");
            return;
        }

        Intent authorizationData;
        try {
            authorizationData = (Intent) wrapper.getParcelableExtra(
                CalendarAuthorizationActivity.EXTRA_AUTHORIZATION_DATA
            );
        } catch (Exception error) {
            call.reject("Could not read the Google Calendar authorization result.");
            return;
        }

        if (authorizationData == null) {
            call.reject("Google Calendar authorization returned an empty result.");
            return;
        }

        try {
            AuthorizationResult authorizationResult =
                getAuthorizationClient().getAuthorizationResultFromIntent(authorizationData);
            resolveAccessToken(call, authorizationResult);
        } catch (ApiException error) {
            call.reject("Google Calendar permission was not granted: " + safeMessage(error));
        } catch (Exception error) {
            call.reject("Could not complete Google Calendar authorization: " + safeMessage(error));
        }
    }

    @PluginMethod
    public void clearAccessToken(PluginCall call) {
        String token = call.getString("accessToken");
        if (token == null || token.trim().isEmpty()) {
            call.resolve();
            return;
        }

        ClearTokenRequest request = ClearTokenRequest.builder()
            .setToken(token)
            .build();

        getAuthorizationClient().clearToken(request)
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(error ->
                call.reject("Could not clear the cached Google Calendar access token: " + safeMessage(error))
            );
    }

    private void resolveAccessToken(PluginCall call, AuthorizationResult result) {
        String accessToken = result == null ? null : result.getAccessToken();
        if (accessToken == null || accessToken.trim().isEmpty()) {
            call.reject("Google did not return a Calendar access token. Please allow Calendar read access and try again.");
            return;
        }

        JSObject response = new JSObject();
        response.put("accessToken", accessToken);
        call.resolve(response);
    }

    private String safeMessage(Exception error) {
        String message = error == null ? null : error.getMessage();
        return message == null || message.trim().isEmpty()
            ? "Please check Google Play services and try again."
            : message;
    }
}
'''.replace("__PACKAGE__", package_name)
activity_source = r'''package __PACKAGE__;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.os.Bundle;

public class CalendarAuthorizationActivity extends Activity {
    public static final String EXTRA_PENDING_INTENT =
        "lk.salarypro.ultimate.extra.PENDING_INTENT";
    public static final String EXTRA_AUTHORIZATION_DATA =
        "lk.salarypro.ultimate.extra.AUTHORIZATION_DATA";
    private static final int REQUEST_CODE = 7301;

    @Override
    @SuppressWarnings("deprecation")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        PendingIntent pendingIntent =
            (PendingIntent) getIntent().getParcelableExtra(EXTRA_PENDING_INTENT);

        if (pendingIntent == null) {
            setResult(Activity.RESULT_CANCELED);
            finish();
            return;
        }

        try {
            startIntentSenderForResult(
                pendingIntent.getIntentSender(),
                REQUEST_CODE,
                null,
                0,
                0,
                0
            );
        } catch (Exception error) {
            setResult(Activity.RESULT_CANCELED);
            finish();
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

        if (requestCode != REQUEST_CODE) {
            return;
        }

        Intent result = new Intent();
        if (data != null) {
            result.putExtra(EXTRA_AUTHORIZATION_DATA, data);
        }
        setResult(resultCode, result);
        finish();
    }
}
'''.replace("__PACKAGE__", package_name)

(java_dir / "SalaryProCalendarAuthPlugin.java").write_text(plugin_source, encoding="utf-8")
(java_dir / "CalendarAuthorizationActivity.java").write_text(activity_source, encoding="utf-8")

if "import android.os.Bundle;" not in main_text:
    main_text = re.sub(
        r"(?m)^(package\s+[A-Za-z0-9_.]+\s*;)",
        r"\1\n\nimport android.os.Bundle;",
        main_text,
        count=1,
    )

registration = "registerPlugin(SalaryProCalendarAuthPlugin.class);"
if registration not in main_text:
    on_create = re.search(
        r"public\s+void\s+onCreate\s*\(\s*Bundle\s+\w+\s*\)\s*\{",
        main_text,
    )
    if on_create:
        insert_at = on_create.end()
        main_text = main_text[:insert_at] + "\n        " + registration + main_text[insert_at:]
    else:
        class_open = re.search(
            r"public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{",
            main_text,
        )
        if not class_open:
            raise SystemExit("ERROR: Could not find the MainActivity BridgeActivity class declaration.")
        insert_at = class_open.end()
        on_create_source = (
            "\n    @Override\n"
            "    public void onCreate(Bundle savedInstanceState) {\n"
            "        " + registration + "\n"
            "        super.onCreate(savedInstanceState);\n"
            "    }\n"
        )
        main_text = main_text[:insert_at] + on_create_source + main_text[insert_at:]

main_activity.write_text(main_text, encoding="utf-8")

app_gradle = ANDROID / "app" / "build.gradle"
if not app_gradle.exists():
    raise SystemExit("ERROR: android/app/build.gradle was not generated by Capacitor.")
gradle_text = app_gradle.read_text(encoding="utf-8")
dependency = "implementation 'com.google.android.gms:play-services-auth:22.0.0'"
if dependency not in gradle_text:
    dependency_block = re.search(r"(?m)^(\s*)dependencies\s*\{", gradle_text)
    if not dependency_block:
        raise SystemExit("ERROR: Could not find the dependencies block in android/app/build.gradle.")
    indent = dependency_block.group(1) + "    "
    insert_at = dependency_block.end()
    gradle_text = gradle_text[:insert_at] + "\n" + indent + dependency + gradle_text[insert_at:]
    app_gradle.write_text(gradle_text, encoding="utf-8")

manifest = ANDROID / "app" / "src" / "main" / "AndroidManifest.xml"
if not manifest.exists():
    raise SystemExit("ERROR: AndroidManifest.xml was not generated by Capacitor.")
manifest_text = manifest.read_text(encoding="utf-8")
activity_name = package_name + ".CalendarAuthorizationActivity"
if "CalendarAuthorizationActivity" not in manifest_text:
    application_close = manifest_text.find("</application>")
    if application_close < 0:
        raise SystemExit("ERROR: Could not find </application> in AndroidManifest.xml.")
    declaration = (
        '\n        <activity android:name="' + activity_name + '"\n'
        '            android:exported="false"\n'
        '            android:excludeFromRecents="true"\n'
        '            android:theme="@android:style/Theme.Translucent.NoTitleBar" />\n'
    )
    manifest_text = manifest_text[:application_close] + declaration + manifest_text[application_close:]
    manifest.write_text(manifest_text, encoding="utf-8")

print("Native Google Calendar AuthorizationClient bridge configured.")
print("Android package: " + package_name)
