#!/usr/bin/env python3
"""Apply secure-window and lifecycle protections to the generated Capacitor Admin Android app."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / "admin-native" / "android"
JAVA_ROOT = ANDROID / "app" / "src" / "main" / "java"
MANIFEST = ANDROID / "app" / "src" / "main" / "AndroidManifest.xml"

if not JAVA_ROOT.exists() or not MANIFEST.exists():
    raise SystemExit("ERROR: Capacitor Android platform has not been generated.")

activities = list(JAVA_ROOT.rglob("MainActivity.java"))
if len(activities) != 1:
    raise SystemExit(f"ERROR: Expected exactly one generated MainActivity.java, found {len(activities)}.")

manifest_text = MANIFEST.read_text(encoding="utf-8")
activity_match = re.search(r"<activity\b(?=[^>]*MainActivity)[^>]*>", manifest_text, re.S)
if not activity_match:
    raise SystemExit("ERROR: MainActivity declaration not found in AndroidManifest.xml.")
config_match = re.search(r'android:configChanges="([^"]+)"', activity_match.group(0))
if not config_match:
    raise SystemExit("ERROR: Capacitor MainActivity has no android:configChanges setting.")
config_values = set(config_match.group(1).split("|"))
required_config = {"orientation", "screenSize", "keyboardHidden"}
missing_config = sorted(required_config - config_values)
if missing_config:
    raise SystemExit("ERROR: Android rotation/state preservation config missing: " + ", ".join(missing_config))

activity = activities[0]
source = activity.read_text(encoding="utf-8")
package_line = next((line.strip() for line in source.splitlines()
                     if line.strip().startswith("package ") and line.strip().endswith(";")), None)
if not package_line:
    raise SystemExit("ERROR: Could not determine generated MainActivity package.")
package_name = package_line[len("package "):-1].strip()

patched = """package PACKAGE_NAME;

import android.content.res.Configuration;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

/**
 * Salary Pro Admin privacy and lifecycle protection.
 * FLAG_SECURE hides this window from screenshots, casting and Android Recents previews.
 */
public class MainActivity extends BridgeActivity {
    private void applySecureWindow() {
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        );
    }

    private void dispatchAdminLifecycleEvent(String eventName) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        WebView webView = getBridge().getWebView();
        webView.post(() -> webView.evaluateJavascript(
            "window.dispatchEvent(new Event('" + eventName + "'));",
            null
        ));
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        applySecureWindow();
        super.onCreate(savedInstanceState);
        applySecureWindow();
    }

    @Override
    protected void onResume() {
        applySecureWindow();
        super.onResume();
        dispatchAdminLifecycleEvent("salaryProAdminAppForeground");
    }

    @Override
    protected void onStop() {
        dispatchAdminLifecycleEvent("salaryProAdminAppBackground");
        super.onStop();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applySecureWindow();
    }
}
""".replace("PACKAGE_NAME", package_name)

if "FLAG_SECURE" in source and "salaryProAdminAppBackground" in source:
    print("Android Admin privacy lifecycle patch is already applied.")
else:
    activity.write_text(patched, encoding="utf-8")
    print("Applied FLAG_SECURE, background/foreground events and rotation retention to " +
          str(activity.relative_to(ROOT)))
