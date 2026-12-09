#!/usr/bin/env python3
"""Apply Android screen privacy and lock-preserving lifecycle hooks to Salary Pro."""
from pathlib import Path
import os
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
    "import android.webkit.JavascriptInterface;",
    "import android.webkit.WebView;",
)


def patch_manifest(path: Path) -> bool:
    if not path.is_file():
        raise RuntimeError(f"Android manifest not found: {path}")
    source = path.read_text(encoding="utf-8")
    activities = list(re.finditer(r"<activity\b(?=[^>]*MainActivity)[^>]*>", source, re.S))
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


def find_matching_brace(source: str, open_index: int) -> int:
    """Return the matching closing brace, ignoring Java strings and comments."""
    depth = 0
    state = "code"
    escaped = False
    i = open_index
    while i < len(source):
        ch = source[i]
        nxt = source[i + 1] if i + 1 < len(source) else ""
        if state == "line_comment":
            if ch == "\n":
                state = "code"
        elif state == "block_comment":
            if ch == "*" and nxt == "/":
                state = "code"
                i += 1
        elif state in ("string", "char"):
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif (state == "string" and ch == '"') or (state == "char" and ch == "'"):
                state = "code"
        else:
            if ch == "/" and nxt == "/":
                state = "line_comment"
                i += 1
            elif ch == "/" and nxt == "*":
                state = "block_comment"
                i += 1
            elif ch == '"':
                state = "string"
            elif ch == "'":
                state = "char"
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    return i
        i += 1
    raise RuntimeError("Unbalanced Java braces while patching MainActivity.")


def find_class(source: str):
    pattern = re.compile(
        r"(?P<header>(?:public\s+)?class\s+MainActivity\s+extends\s+BridgeActivity\s*)\{"
    )
    matches = list(pattern.finditer(source))
    if len(matches) != 1:
        raise RuntimeError(
            "Expected exactly one standard MainActivity extending BridgeActivity; "
            f"found {len(matches)}."
        )
    match = matches[0]
    end = find_matching_brace(source, match.end() - 1)
    return match, end


def find_method(source: str, method_name: str):
    pattern = re.compile(
        rf"(?:(?:@Override)\s*)?(?:public|protected)\s+void\s+{re.escape(method_name)}\s*\([^)]*\)\s*\{{"
    )
    matches = list(pattern.finditer(source))
    if len(matches) > 1:
        raise RuntimeError(f"MainActivity contains more than one {method_name} method.")
    if not matches:
        return None
    match = matches[0]
    end = find_matching_brace(source, match.end() - 1)
    return match, end


def add_statement_once(body: str, statement: str, at_start: bool = False) -> str:
    if statement in body:
        return body
    if at_start:
        return "\n        " + statement + "\n" + body
    return body.rstrip() + "\n        " + statement + "\n    "


def patch_or_add_method(source: str, name: str, parameters: str, return_type: str,
                        statements: tuple[str, ...], super_call: str | None = None,
                        call_after_super: tuple[str, ...] = ()) -> str:
    method = find_method(source, name)
    if method is None:
        body = "\n"
        for statement in statements:
            body += "        " + statement + "\n"
        if super_call:
            body += "        " + super_call + "\n"
        for statement in call_after_super:
            body += "        " + statement + "\n"
        method_text = (
            f"\n    @Override\n    {return_type} {name}({parameters}) {{"
            + body + "    }\n"
        )
        class_match, class_end = find_class(source)
        insert_at = class_end
        return source[:insert_at] + method_text + source[insert_at:]

    match, end = method
    body = source[match.end():end]
    for statement in statements:
        body = add_statement_once(body, statement, at_start=True)
    if super_call:
        if super_call not in body:
            body = body.rstrip() + "\n        " + super_call + "\n    "
        for statement in call_after_super:
            if statement not in body:
                super_match = re.search(re.escape(super_call), body)
                if not super_match:
                    raise RuntimeError(f"Could not place lifecycle statement after {super_call}.")
                position = super_match.end()
                body = body[:position] + "\n        " + statement + body[position:]
    else:
        for statement in call_after_super:
            body = add_statement_once(body, statement, at_start=False)
    return source[:match.end()] + body + source[end:]


def patch_activity(path: Path, screen_capture_mode: str = 'secure') -> bool:
    if not path.is_file():
        raise RuntimeError(f"MainActivity.java not found: {path}")
    original = path.read_text(encoding="utf-8")
    source = original
    if MARKER in source:
        required = (
            "salaryProAppBackground",
            "salaryProAppForeground",
            "salaryProAppConfigurationChanged",
            "onConfigurationChanged",
            "WindowManager.LayoutParams.FLAG_SECURE",
            "JavascriptInterface",
            "SalaryProScreenCaptureBridge",
            "installSalaryProScreenCaptureBridge();",
            'getBoolean("screenCaptureProtectionEnabled", true)',
            'putBoolean("screenCaptureProtectionEnabled", enabled)',
        )
        missing = [item for item in required if item not in source]
        if missing:
            raise RuntimeError("Partial Salary Pro Android security patch detected; missing: " + ", ".join(missing))
        return False

    package = re.search(r"(?m)^\s*package\s+[A-Za-z0-9_.]+\s*;", source)
    if not package:
        raise RuntimeError("Could not identify the generated MainActivity Java package.")
    class_match, class_end = find_class(source)
    imports = {item.strip() for item in re.findall(r"(?m)^\s*import\s+[^;]+;", source)}
    if "import com.getcapacitor.BridgeActivity;" not in imports:
        raise RuntimeError("Generated MainActivity is missing the Capacitor BridgeActivity import.")
    required_imports = list(IMPORTS)
    missing_imports = [item for item in required_imports if item not in imports]
    if missing_imports:
        import_matches = list(re.finditer(r"(?m)^\s*import\s+[^;]+;", source))
        insert_at = max(m.end() for m in import_matches) if import_matches else package.end()
        source = source[:insert_at] + "\n" + "\n".join(missing_imports) + source[insert_at:]

    helper_methods = f"""
    // {MARKER}: screen capture protection defaults to ON and can be changed only by the app's Settings control.
    private boolean isSalaryProScreenCaptureProtectionEnabled() {{
        return getSharedPreferences("SalaryProSecurity", MODE_PRIVATE)
            .getBoolean("screenCaptureProtectionEnabled", true);
    }}

    private void applySalaryProSecureWindow() {{
        if (isSalaryProScreenCaptureProtectionEnabled()) {{
            getWindow().setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE
            );
        }} else {{
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }}
    }}

    private final class SalaryProScreenCaptureBridge {{
        @JavascriptInterface
        public boolean isProtectionEnabled() {{
            return isSalaryProScreenCaptureProtectionEnabled();
        }}

        @JavascriptInterface
        public void setProtectionEnabled(boolean enabled) {{
            getSharedPreferences("SalaryProSecurity", MODE_PRIVATE)
                .edit()
                .putBoolean("screenCaptureProtectionEnabled", enabled)
                .apply();
            runOnUiThread(() -> applySalaryProSecureWindow());
        }}
    }}

    private void installSalaryProScreenCaptureBridge() {{
        if (getBridge() == null || getBridge().getWebView() == null) return;
        getBridge().getWebView().addJavascriptInterface(
            new SalaryProScreenCaptureBridge(),
            "SalaryProScreenCapture"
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
"""
    # Recompute the class offsets after the import insertion.
    class_match, class_end = find_class(source)
    source = source[:class_match.end()] + helper_methods + source[class_match.end():]

    source = patch_or_add_method(
        source, "onCreate", "Bundle savedInstanceState", "protected void",
        ("applySalaryProSecureWindow();",),
        "super.onCreate(savedInstanceState);",
        ("applySalaryProSecureWindow();", "installSalaryProScreenCaptureBridge();"),
    )
    source = patch_or_add_method(
        source, "onResume", "", "public void",
        ("applySalaryProSecureWindow();",),
        "super.onResume();",
        ('dispatchSalaryProLifecycleEvent("salaryProAppForeground");',),
    )
    source = patch_or_add_method(
        source, "onStop", "", "public void",
        ('dispatchSalaryProLifecycleEvent("salaryProAppBackground");',),
        "super.onStop();",
    )
    source = patch_or_add_method(
        source, "onConfigurationChanged", "Configuration newConfig", "public void",
        (),
        "super.onConfigurationChanged(newConfig);",
        (
            "applySalaryProSecureWindow();",
            'dispatchSalaryProLifecycleEvent("salaryProAppConfigurationChanged");',
        ),
    )

    # Verify every required hook before writing the generated Java source.
    required = [
        "salaryProAppBackground",
        "salaryProAppForeground",
        "salaryProAppConfigurationChanged",
        "onConfigurationChanged",
        "applySalaryProSecureWindow();",
        "WindowManager.LayoutParams.FLAG_SECURE",
        "JavascriptInterface",
        "SalaryProScreenCaptureBridge",
        "installSalaryProScreenCaptureBridge();",
        'getBoolean("screenCaptureProtectionEnabled", true)',
        'putBoolean("screenCaptureProtectionEnabled", enabled)',
    ]
    missing = [item for item in required if item not in source]
    if missing:
        raise RuntimeError("Native Android patch is incomplete; missing: " + ", ".join(missing))

    path.write_text(source, encoding="utf-8")
    return True


def apply_security_patch(root: Path, screen_capture_mode: str = "secure") -> tuple[bool, bool]:
    if screen_capture_mode not in {"secure", "demo"}:
        raise ValueError("SALARY_PRO_SCREEN_CAPTURE_MODE must be 'secure' or 'demo'.")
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
    activity_changed = patch_activity(activities[0], screen_capture_mode)
    return manifest_changed, activity_changed


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    screen_capture_mode = os.environ.get("SALARY_PRO_SCREEN_CAPTURE_MODE", "secure").strip().lower()
    try:
        manifest_changed, activity_changed = apply_security_patch(root, screen_capture_mode)
    except Exception as error:
        print(f"ERROR: Android security hardening was not applied: {error}", file=sys.stderr)
        return 1
    print("Android manifest rotation handling: " + ("updated" if manifest_changed else "already configured"))
    print("Android MainActivity lifecycle protection: " + ("updated" if activity_changed else "already configured"))
    print("PASS: FLAG_SECURE enabled by default; app Settings can persistently enable or disable screen capture protection.")
    print("PASS: lifecycle and rotation hooks reapply the user's saved protection preference.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
