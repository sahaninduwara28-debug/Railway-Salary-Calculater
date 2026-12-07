#!/usr/bin/env python3
"""Apply Android screen privacy and lock-preserving lifecycle hooks to Salary Pro."""
from pathlib import Path
import re
import sys

MARKER = "SALARY_PRO_ANDROID_SECURITY_V1"
REQUIRED_CONFIG_CHANGES = (
    "orientation",
    "screenSize",
    "smallestScreenSize",
    "screenLayout",
    "keyboardHidden",
    "uiMode",
)
IMPORTS = (
    "import android.content.res.Configuration;",
    "import android.os.Bundle;",
    "import android.view.WindowManager;",
    "import android.webkit.WebView;",
)


def patch_manifest(path: Path) -> bool:
    if not path.is_file():
        raise RuntimeError(f"Android manifest not found: {path}")
    source = path.read_text(encoding="utf-8")
    activities = list(re.finditer(r"<activity\\b(?=[^>]*MainActivity)[^>]*>", source, re.S))
    if len(activities) != 1:
        raise RuntimeError(
            "Expected exactly one MainActivity declaration in AndroidManifest.xml; "
            f"found {len(activities)}."
        )

    match = activities[0]
    tag = match.group(0)
    config = re.search(r'android:configChanges="([^"]*)"', tag)
    current = config.group(1).split("|") if config else []
    merged = list(dict.fromkeys([item for item in current if item] + list(REQUIRED_CONFIG_CHANGES)))
    config_value = "|".join(merged)
    if config:
        new_tag = tag[:config.start(1)] + config_value + tag[config.end(1):]
    else:
        new_tag = tag[:-1] + f' android:configChanges="{config_value}">'

    orientation = re.search(r'android:screenOrientation="([^"]+)"', new_tag)
    if orientation and orientation.group(1) in {
        "portrait", "reversePortrait", "sensorPortrait", "userPortrait",
        "landscape", "reverseLandscape", "sensorLandscape", "userLandscape",
    }:
        raise RuntimeError(
            "MainActivity has a fixed screenOrientation. Remove the fixed orientation "
            "so rotation can be handled without recreating or bypassing App Lock."
        )

    updated = source[:match.start()] + new_tag + source[match.end():]
    if updated != source:
        path.write_text(updated, encoding="utf-8")
        return True
    return False


def patch_activity(path: Path) -> bool:
    if not path.is_file():
        raise RuntimeError(f"MainActivity.java not found: {path}")
    source = path.read_text(encoding="utf-8")
    if MARKER in source:
        required = (
            "WindowManager.LayoutParams.FLAG_SECURE",
            "salaryProAppBackground",
            "salaryProAppForeground",
            "salaryProAppConfigurationChanged",
            "onConfigurationChanged",
        )
        missing = [item for item in required if item not in source]
        if missing:
            raise RuntimeError("Partial Salary Pro Android security patch detected; missing: " + ", ".join(missing))
        return False

    package = re.search(r"(?m)^\\s*package\\s+[A-Za-z0-9_.]+\\s*;", source)
    if not package:
        raise RuntimeError("Could not identify the generated MainActivity Java package.")
    class_match = re.search(
        r"(?P<declaration>(?:public\\s+)?class\\s+MainActivity\\s+extends\\s+BridgeActivity\\s*)\\{(?P<body>[\\s\\S]*)\\}\\s*$",
        source,
    )
    if not class_match:
        raise RuntimeError("Expected the standard Capacitor MainActivity extending BridgeActivity.")

    body = class_match.group("body")
    # Do not overwrite custom native code unexpectedly.
    body_without_comments = re.sub(r"/\\*[\\s\\S]*?\\*/|//[^\\n]*", "", body).strip()
    if body_without_comments:
        raise RuntimeError(
            "MainActivity already contains custom code. Review it before applying the "
            "Salary Pro security methods; no native code was overwritten."
        )

    existing_imports = {item.strip() for item in re.findall(r"(?m)^\\s*import\\s+[^;]+;", source)}
    bridge_import = "import com.getcapacitor.BridgeActivity;"
    if bridge_import not in existing_imports:
        raise RuntimeError("Generated MainActivity is missing the Capacitor BridgeActivity import.")
    missing_imports = [item for item in IMPORTS if item not in existing_imports]

    import_matches = list(re.finditer(r"(?m)^\\s*import\\s+[^;]+;", source))
    insert_at = max(m.end() for m in import_matches) if import_matches else package.end()
    source = source[:insert_at] + ("\\n" + "\\n".join(missing_imports) if missing_imports else "") + source[insert_at:]
    # Re-find the class after imports have been inserted.
    class_match = re.search(
        r"(?P<declaration>(?:public\\s+)?class\\s+MainActivity\\s+extends\\s+BridgeActivity\\s*)\\{(?P<body>[\\s\\S]*)\\}\\s*$",
        source,
    )
    if not class_match:
        raise RuntimeError("Could not re-locate MainActivity after adding imports.")

    class_body = f'''
    // {MARKER}: block screenshots/recordings/Recents snapshots and preserve app lock on resume/rotation.
    private void applySalaryProSecureWindow() {{
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        );
    }}

    private void dispatchSalaryProLifecycleEvent(String eventName) {{
        if (getBridge() == null || getBridge().getWebView() == null) return;
        WebView webView = getBridge().getWebView();
        webView.post(() -> webView.evaluateJavascript(
            "window.dispatchEvent(new Event('" + eventName + "'));",
            null
        ));
    }}

    @Override
    protected void onCreate(Bundle savedInstanceState) {{
        applySalaryProSecureWindow();
        super.onCreate(savedInstanceState);
        applySalaryProSecureWindow();
    }}

    @Override
    public void onResume() {{
        applySalaryProSecureWindow();
        super.onResume();
        dispatchSalaryProLifecycleEvent("salaryProAppForeground");
    }}

    @Override
    public void onStop() {{
        dispatchSalaryProLifecycleEvent("salaryProAppBackground");
        super.onStop();
    }}

    @Override
    public void onConfigurationChanged(Configuration newConfig) {{
        super.onConfigurationChanged(newConfig);
        applySalaryProSecureWindow();
        dispatchSalaryProLifecycleEvent("salaryProAppConfigurationChanged");
    }}
'''
    declaration = class_match.group("declaration")
    updated = source[:class_match.start()] + declaration + "{" + class_body + "}\\n"
    path.write_text(updated, encoding="utf-8")
    return True


def apply_security_patch(root: Path) -> tuple[bool, bool]:
    android = root / "android"
    manifest = android / "app" / "src" / "main" / "AndroidManifest.xml"
    java_root = android / "app" / "src" / "main" / "java"
    activities = list(java_root.rglob("MainActivity.java")) if java_root.exists() else []
    if len(activities) != 1:
        raise RuntimeError(
            "Expected exactly one generated MainActivity.java; found "
            f"{len(activities)}. Run npx cap sync android first."
        )
    manifest_changed = patch_manifest(manifest)
    activity_changed = patch_activity(activities[0])
    return manifest_changed, activity_changed


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    try:
        manifest_changed, activity_changed = apply_security_patch(root)
    except Exception as error:  # Fail closed; don't build an APK with partial protection.
        print(f"ERROR: Android security hardening was not applied: {error}", file=sys.stderr)
        return 1
    print("Android manifest rotation handling: " + ("updated" if manifest_changed else "already configured"))
    print("Android MainActivity FLAG_SECURE/lifecycle protection: " + ("updated" if activity_changed else "already configured"))
    print("PASS: FLAG_SECURE + background/foreground + rotation lock-state bridge configured.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
