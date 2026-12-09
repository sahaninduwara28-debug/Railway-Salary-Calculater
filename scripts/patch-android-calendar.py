#!/usr/bin/env python3
"""Install a free, on-device Google Calendar AuthorizationClient bridge."""
from pathlib import Path
import re
import sys

PLUGIN_CLASS = "SalaryProCalendarAuthorizationPlugin"
PLAY_SERVICES_AUTH = "com.google.android.gms:play-services-auth:21.6.0"

PLUGIN_SOURCE = r"""package __PACKAGE__;

import android.app.Activity;
import android.app.PendingIntent;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.auth.api.identity.RevokeAccessRequest;
import com.google.android.gms.common.api.Scope;

import java.util.Arrays;
import java.util.List;

@CapacitorPlugin(name = "SalaryProCalendarAuthorization")
public class SalaryProCalendarAuthorizationPlugin extends Plugin {
    private static final String CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events.owned.readonly";
    private static final String EMAIL_SCOPE = "https://www.googleapis.com/auth/userinfo.email";

    private ActivityResultLauncher<IntentSenderRequest> authorizationLauncher;
    private PluginCall pendingAuthorizationCall;

    @Override
    public void load() {
        authorizationLauncher = getBridge().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            this::handleAuthorizationResult
        );
    }

    @PluginMethod
    public void authorizeCalendar(PluginCall call) {
        requestCalendarAccess(call, true);
    }

    @PluginMethod
    public void getCalendarAccessToken(PluginCall call) {
        requestCalendarAccess(call, false);
    }

    private void requestCalendarAccess(PluginCall call, boolean allowConsentUi) {
        if (authorizationLauncher == null) {
            call.reject("Google Calendar authorization is not ready. Restart Salary Pro and try again.");
            return;
        }
        if (pendingAuthorizationCall != null) {
            call.reject("A Google Calendar permission request is already in progress.");
            return;
        }
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(requestedScopes())
            .build();
        Identity.getAuthorizationClient(getActivity())
            .authorize(request)
            .addOnSuccessListener(getActivity(), result -> {
                if (result.hasResolution()) {
                    if (!allowConsentUi) {
                        JSObject response = new JSObject();
                        response.put("authorized", false);
                        response.put("requiresConsent", true);
                        call.resolve(response);
                        return;
                    }
                    PendingIntent pendingIntent = result.getPendingIntent();
                    if (pendingIntent == null) {
                        call.reject("Google requested permission approval but no approval screen was returned.");
                        return;
                    }
                    pendingAuthorizationCall = call;
                    IntentSenderRequest senderRequest =
                        new IntentSenderRequest.Builder(pendingIntent.getIntentSender()).build();
                    authorizationLauncher.launch(senderRequest);
                    return;
                }
                resolveAccessToken(call, result);
            })
            .addOnFailureListener(getActivity(), error ->
                call.reject("Google Calendar authorization failed: " + safeMessage(error))
            );
    }

    private void handleAuthorizationResult(ActivityResult result) {
        PluginCall call = pendingAuthorizationCall;
        pendingAuthorizationCall = null;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("Google Calendar permission approval was cancelled.");
            return;
        }
        try {
            AuthorizationResult authorizationResult =
                Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData());
            resolveAccessToken(call, authorizationResult);
        } catch (Exception error) {
            call.reject("Google Calendar permission result could not be read: " + safeMessage(error));
        }
    }

    private void resolveAccessToken(PluginCall call, AuthorizationResult result) {
        String token = result.getAccessToken();
        if (token == null || token.trim().isEmpty()) {
            call.reject("Google did not provide a Calendar access token. Please reconnect Calendar.");
            return;
        }
        JSObject response = new JSObject();
        response.put("authorized", true);
        response.put("accessToken", token);
        call.resolve(response);
    }

    @PluginMethod
    public void disconnectCalendar(PluginCall call) {
        RevokeAccessRequest request = RevokeAccessRequest.builder()
            .setScopes(requestedScopes())
            .build();
        Identity.getAuthorizationClient(getActivity())
            .revokeAccess(request)
            .addOnSuccessListener(getActivity(), unused -> call.resolve())
            .addOnFailureListener(getActivity(), error ->
                call.reject("Google Calendar access could not be revoked: " + safeMessage(error))
            );
    }

    private List<Scope> requestedScopes() {
        return Arrays.asList(new Scope(CALENDAR_SCOPE), new Scope(EMAIL_SCOPE));
    }

    private String safeMessage(Exception error) {
        String message = error == null ? "" : error.getMessage();
        return message == null || message.trim().isEmpty()
            ? "Google Play services returned an unknown error."
            : message;
    }
}
"""

def patch_android_project(root: Path) -> None:
    root = Path(root)
    app_dir = root / "android" / "app"
    java_root = app_dir / "src" / "main" / "java"
    main_files = list(java_root.rglob("MainActivity.java")) if java_root.exists() else []
    if len(main_files) != 1:
        raise RuntimeError(f"Expected exactly one generated MainActivity.java, found {len(main_files)}")
    main_file = main_files[0]
    main_text = main_file.read_text(encoding="utf-8")
    package_match = re.search(r"(?m)^\s*package\s+([A-Za-z0-9_.]+)\s*;", main_text)
    if not package_match:
        raise RuntimeError("Could not detect Android package name from MainActivity.java")
    package_name = package_match.group(1)

    plugin_file = main_file.parent / f"{PLUGIN_CLASS}.java"
    plugin_file.write_text(PLUGIN_SOURCE.replace("__PACKAGE__", package_name), encoding="utf-8")

    registration = f"registerPlugin({PLUGIN_CLASS}.class);"
    if registration not in main_text:
        super_match = re.search(r"(?m)^(\s*)super\.onCreate\(savedInstanceState\);", main_text)
        if super_match:
            indent = super_match.group(1)
            main_text = main_text[:super_match.start()] + (
                f"{indent}{registration}\n{indent}super.onCreate(savedInstanceState);"
            ) + main_text[super_match.end():]
        else:
            class_match = re.search(r"(?m)(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)", main_text)
            if not class_match:
                raise RuntimeError("Could not locate generated BridgeActivity MainActivity class")
            if "import android.os.Bundle;" not in main_text:
                main_text = main_text.replace(
                    package_match.group(0),
                    package_match.group(0) + "\n\nimport android.os.Bundle;",
                    1
                )
            new_class = (
                class_match.group(1) + "\n"
                "    @Override\n"
                "    public void onCreate(Bundle savedInstanceState) {\n"
                f"        {registration}\n"
                "        super.onCreate(savedInstanceState);\n"
                "    }\n"
            )
            main_text = main_text.replace(class_match.group(1), new_class, 1)
        main_file.write_text(main_text, encoding="utf-8")

    gradle_file = app_dir / "build.gradle"
    if not gradle_file.exists():
        raise RuntimeError("Generated android/app/build.gradle was not found")
    gradle_text = gradle_file.read_text(encoding="utf-8")
    if PLAY_SERVICES_AUTH not in gradle_text:
        dependencies_match = re.search(r"(?m)^dependencies\s*\{", gradle_text)
        if not dependencies_match:
            raise RuntimeError("Could not locate dependencies block in android/app/build.gradle")
        gradle_text = (
            gradle_text[:dependencies_match.end()]
            + f"\n    implementation '{PLAY_SERVICES_AUTH}'"
            + gradle_text[dependencies_match.end():]
        )
        gradle_file.write_text(gradle_text, encoding="utf-8")
    print("Installed native Google Calendar AuthorizationClient bridge.")
    print("Calendar authorization and event retrieval run directly on the Android device.")

if __name__ == "__main__":
    try:
        patch_android_project(Path(__file__).resolve().parents[1])
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise
