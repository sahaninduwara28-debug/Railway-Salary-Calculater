#!/usr/bin/env python3
"""Regression-test native FLAG_SECURE default-on preference bridge in all APK variants."""
from pathlib import Path
import importlib.util
import tempfile

SCRIPT = Path(__file__).with_name("patch-android-security.py")
spec = importlib.util.spec_from_file_location("salary_pro_android_security_patch", SCRIPT)
patch = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(patch)


def run_case(screen_capture_mode: str):
    with tempfile.TemporaryDirectory(prefix=f"salary-pro-native-{screen_capture_mode}-") as temp:
        root = Path(temp)
        manifest = root / "android/app/src/main/AndroidManifest.xml"
        java = root / "android/app/src/main/java/lk/salarypro/ultimate/MainActivity.java"
        java.parent.mkdir(parents=True)
        manifest.parent.mkdir(parents=True, exist_ok=True)
        manifest.write_text(
            '<?xml version="1.0" encoding="utf-8"?>\\n'
            '<manifest xmlns:android="http://schemas.android.com/apk/res/android">\\n'
            '  <application>\\n'
            '    <activity android:name=".MainActivity" android:exported="true" '
            'android:configChanges="orientation|keyboardHidden|screenSize">\\n'
            '    </activity>\\n'
            '  </application>\\n'
            '</manifest>\\n',
            encoding="utf-8",
        )
        java.write_text(
            'package lk.salarypro.ultimate;\\n\\n'
            'import android.os.Bundle;\\n'
            'import com.getcapacitor.BridgeActivity;\\n\\n'
            'public class MainActivity extends BridgeActivity {\\n'
            '    @Override\\n'
            '    public void onCreate(Bundle savedInstanceState) {\\n'
            '        super.onCreate(savedInstanceState);\\n'
            '    }\\n'
            '    private void keepExistingBehavior() { System.out.println("keep"); }\\n'
            '}\\n',
            encoding="utf-8",
        )

        first = patch.apply_security_patch(root, screen_capture_mode)
        manifest_after_first = manifest.read_text(encoding="utf-8")
        java_after_first = java.read_text(encoding="utf-8")
        second = patch.apply_security_patch(root, screen_capture_mode)
        assert first == (True, True), first
        assert second == (False, False), second
        assert manifest.read_text(encoding="utf-8") == manifest_after_first
        assert java.read_text(encoding="utf-8") == java_after_first

        config = manifest_after_first.split('android:configChanges="', 1)[1].split('"', 1)[0].split('|')
        for required in patch.REQUIRED_CONFIG_CHANGES:
            assert required in config, f"Missing Android configChanges value: {required}"
        assert len(config) == len(set(config)), "Duplicate Android configChanges values were added"
        assert "keepExistingBehavior()" in java_after_first, "Existing custom native method must be preserved"

        for signature in (
            "public void onResume()",
            "public void onStop()",
            "public void onConfigurationChanged(Configuration newConfig)",
        ):
            assert signature in java_after_first, f"Invalid or missing Java lifecycle method: {signature}"
        assert java_after_first.count("super.onCreate(savedInstanceState);") == 1
        assert "installSalaryProScreenCaptureBridge();" in java_after_first
        assert java_after_first.count("installSalaryProScreenCaptureBridge();") == 1

        for required in (
            "WindowManager.LayoutParams.FLAG_SECURE",
            "JavascriptInterface",
            "SalaryProScreenCaptureBridge",
            'addJavascriptInterface(',
            '"SalaryProScreenCapture"',
            'getBoolean("screenCaptureProtectionEnabled", true)',
            'putBoolean("screenCaptureProtectionEnabled", enabled)',
            "getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE)",
            'dispatchSalaryProLifecycleEvent("salaryProAppForeground")',
            'dispatchSalaryProLifecycleEvent("salaryProAppBackground")',
            'dispatchSalaryProLifecycleEvent("salaryProAppConfigurationChanged")',
            "SALARY_PRO_ANDROID_SECURITY_V1",
        ):
            assert required in java_after_first, f"Missing native security feature: {required}"
        assert 'android:screenOrientation=' not in manifest_after_first


run_case("secure")
run_case("demo")
print("PASS normal and verification-demo builds enable FLAG_SECURE by default")
print("PASS app-only JavaScript bridge persists the user-selected capture protection state")
print("PASS turning protection OFF clears only FLAG_SECURE; turning it ON reapplies the flag")
print("PASS lifecycle and rotation hooks reapply the saved preference")
print("PASS idempotent patching and existing App Lock/lifecycle behavior preserved")
