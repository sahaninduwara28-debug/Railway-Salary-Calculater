#!/usr/bin/env python3
"""Install a read-only Gemini Nano availability bridge in the generated Capacitor Android project."""
from pathlib import Path
import re
import sys

PLUGIN_CLASS = "SalaryProGeminiNanoPlugin"
PLUGIN_NAME = "SalaryProGeminiNano"
GENAI_DEPENDENCY = "implementation 'com.google.mlkit:genai-prompt:1.0.0'"

PLUGIN_SOURCE = r"""package __PACKAGE__;

import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.genai.common.FeatureStatus;
import com.google.mlkit.genai.prompt.Generation;
import com.google.mlkit.genai.prompt.java.GenerativeModelFutures;

import java.util.concurrent.Executor;

@CapacitorPlugin(name = "SalaryProGeminiNano")
public class SalaryProGeminiNanoPlugin extends Plugin {
    @PluginMethod
    public void checkAvailability(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            JSObject unsupported = new JSObject();
            unsupported.put("status", "UNAVAILABLE");
            unsupported.put("statusCode", FeatureStatus.UNAVAILABLE);
            unsupported.put("reason", "ANDROID_API_LEVEL_UNSUPPORTED");
            unsupported.put("androidApiLevel", Build.VERSION.SDK_INT);
            unsupported.put("deviceModel", Build.MANUFACTURER + " " + Build.MODEL);
            call.resolve(unsupported);
            return;
        }

        try {
            GenerativeModelFutures model =
                GenerativeModelFutures.from(Generation.INSTANCE.getClient());
            ListenableFuture<Integer> pendingStatus = model.checkStatus();

            Executor mainExecutor = command ->
                new Handler(Looper.getMainLooper()).post(command);

            pendingStatus.addListener(() -> {
                try {
                    int statusCode = pendingStatus.get();
                    JSObject result = new JSObject();
                    result.put("status", statusName(statusCode));
                    result.put("statusCode", statusCode);
                    result.put("available", statusCode == FeatureStatus.AVAILABLE);
                    result.put("androidApiLevel", Build.VERSION.SDK_INT);
                    result.put("deviceModel", Build.MANUFACTURER + " " + Build.MODEL);
                    call.resolve(result);
                } catch (Exception error) {
                    call.reject("Gemini Nano availability check failed: " + safeMessage(error));
                }
            }, mainExecutor);
        } catch (Exception error) {
            call.reject("Gemini Nano availability check could not start: " + safeMessage(error));
        }
    }

    private String statusName(int statusCode) {
        if (statusCode == FeatureStatus.AVAILABLE) return "AVAILABLE";
        if (statusCode == FeatureStatus.DOWNLOADABLE) return "DOWNLOADABLE";
        if (statusCode == FeatureStatus.DOWNLOADING) return "DOWNLOADING";
        if (statusCode == FeatureStatus.UNAVAILABLE) return "UNAVAILABLE";
        return "UNKNOWN";
    }

    private String safeMessage(Exception error) {
        String message = error == null ? null : error.getMessage();
        if (message == null || message.trim().isEmpty()) {
            return "Android AICore did not return an availability result.";
        }
        return message.length() > 240 ? message.substring(0, 240) : message;
    }
}
"""

def patch_main_activity(main_activity: Path) -> bool:
    source = main_activity.read_text(encoding="utf-8")
    package_match = re.search(r"(?m)^\s*package\s+([A-Za-z0-9_.]+)\s*;", source)
    if not package_match:
        raise RuntimeError("Could not detect the Android package name from MainActivity.java.")

    generated = PLUGIN_SOURCE.replace("__PACKAGE__", package_match.group(1))
    plugin_file = main_activity.parent / f"{PLUGIN_CLASS}.java"
    plugin_changed = not plugin_file.exists() or plugin_file.read_text(encoding="utf-8") != generated
    if plugin_changed:
        plugin_file.write_text(generated, encoding="utf-8")

    registration = f"registerPlugin({PLUGIN_CLASS}.class);"
    if registration in source:
        return plugin_changed

    super_call = re.search(r"(?m)^(\s*)super\.onCreate\(savedInstanceState\);", source)
    if super_call:
        indent = super_call.group(1)
        source = (
            source[:super_call.start()]
            + f"{indent}{registration}\n{indent}super.onCreate(savedInstanceState);"
            + source[super_call.end():]
        )
    else:
        class_match = re.search(
            r"(?m)(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)",
            source,
        )
        if not class_match:
            raise RuntimeError("Could not locate MainActivity extending BridgeActivity.")
        if "import android.os.Bundle;" not in source:
            source = (
                source[:package_match.end()]
                + "\n\nimport android.os.Bundle;"
                + source[package_match.end():]
            )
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

    main_activity.write_text(source, encoding="utf-8")
    return True

def patch_gradle(app_gradle: Path) -> bool:
    if not app_gradle.is_file():
        raise RuntimeError("android/app/build.gradle was not generated by Capacitor.")
    source = app_gradle.read_text(encoding="utf-8")
    if GENAI_DEPENDENCY in source:
        return False

    dependency_blocks = list(re.finditer(r"(?m)^\s*dependencies\s*\{", source))
    if not dependency_blocks:
        raise RuntimeError("Could not find the dependencies block in android/app/build.gradle.")
    block = dependency_blocks[-1]
    indent = re.match(r"\s*", block.group(0)).group(0) + "    "
    insert_at = block.end()
    updated = source[:insert_at] + "\n" + indent + GENAI_DEPENDENCY + source[insert_at:]
    app_gradle.write_text(updated, encoding="utf-8")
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
    plugin_changed = patch_main_activity(main_files[0])
    gradle_changed = patch_gradle(root / "android" / "app" / "build.gradle")
    return plugin_changed, gradle_changed

if __name__ == "__main__":
    try:
        root = Path(__file__).resolve().parents[1]
        plugin_changed, gradle_changed = patch_android_project(root)
    except Exception as error:
        print("ERROR: Could not install the Sally Gemini Nano availability bridge: " + str(error), file=sys.stderr)
        raise SystemExit(1)
    print("Sally Gemini Nano read-only availability bridge: installed/updated.")
    print("Gradle dependency: " + GENAI_DEPENDENCY)
    print("No model download, prompt inference, network request, or payroll-data access is included.")
