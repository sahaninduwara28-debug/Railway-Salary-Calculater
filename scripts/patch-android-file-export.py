#!/usr/bin/env python3
"""Install a native Android Downloads bridge for local Developer Diagnostics JSON export."""
from pathlib import Path
import re
import sys

PLUGIN_CLASS = "SalaryProFileExportPlugin"
PLUGIN_SOURCE = r"""package __PACKAGE__;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "SalaryProFileExport")
public class SalaryProFileExportPlugin extends Plugin {
    @PluginMethod
    public void saveTextFile(PluginCall call) {
        String fileName = call.getString("filename");
        String content = call.getString("content");
        String mimeType = call.getString("mimeType");
        if (mimeType == null || mimeType.trim().isEmpty()) mimeType = "application/json";

        if (fileName == null || !fileName.matches("^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$")
            || ".".equals(fileName) || "..".equals(fileName)) {
            call.reject("The export filename is invalid.");
            return;
        }
        if (content == null || content.isEmpty()) {
            call.reject("There is no diagnostic content to export.");
            return;
        }
        if (!"application/json".equals(mimeType) && !"text/plain".equals(mimeType)) {
            call.reject("Only JSON and plain-text exports are supported.");
            return;
        }
        if (content.length() > 2 * 1024 * 1024) {
            call.reject("The diagnostic export is larger than the 2 MB limit.");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.reject("Saving directly to Android Downloads requires Android 10 or later.");
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        Uri savedUri = null;
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
            values.put(
                MediaStore.MediaColumns.RELATIVE_PATH,
                Environment.DIRECTORY_DOWNLOADS + "/Salary Pro"
            );
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);

            Uri collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            savedUri = resolver.insert(collection, values);
            if (savedUri == null) throw new IllegalStateException("Android could not create the Downloads file.");

            byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
            try (OutputStream output = resolver.openOutputStream(savedUri, "w")) {
                if (output == null) throw new IllegalStateException("Android could not open the Downloads file.");
                output.write(bytes);
                output.flush();
            }

            ContentValues ready = new ContentValues();
            ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (resolver.update(savedUri, ready, null, null) <= 0) {
                throw new IllegalStateException("Android could not finish saving the Downloads file.");
            }

            JSObject result = new JSObject();
            result.put("fileName", fileName);
            result.put("location", "Downloads/Salary Pro/" + fileName);
            result.put("bytes", bytes.length);
            result.put("uri", savedUri.toString());
            call.resolve(result);
        } catch (Exception error) {
            if (savedUri != null) {
                try { resolver.delete(savedUri, null, null); } catch (Exception ignored) { }
            }
            call.reject(
                "Could not save the diagnostic JSON to Android Downloads: "
                    + safeMessage(error),
                error
            );
        }
    }

    private String safeMessage(Exception error) {
        String message = error == null ? null : error.getMessage();
        return message == null || message.trim().isEmpty()
            ? "Unknown Android file export error."
            : message;
    }
}
""";

def patch_main_activity(path: Path) -> bool:
    if not path.is_file():
        raise RuntimeError(f"MainActivity.java not found: {path}")
    source = path.read_text(encoding="utf-8")
    package_match = re.search(r"(?m)^\s*package\s+([A-Za-z0-9_.]+)\s*;", source)
    if not package_match:
        raise RuntimeError("Could not detect Android package name.")

    plugin_file = path.parent / f"{PLUGIN_CLASS}.java"
    generated = PLUGIN_SOURCE.replace("__PACKAGE__", package_match.group(1))
    plugin_changed = not plugin_file.exists() or plugin_file.read_text(encoding="utf-8") != generated
    if plugin_changed:
        plugin_file.write_text(generated, encoding="utf-8")

    registration = f"registerPlugin({PLUGIN_CLASS}.class);"
    if registration in source:
        return plugin_changed

    super_match = re.search(r"(?m)^(\s*)super\.onCreate\(savedInstanceState\);", source)
    if super_match:
        indent = super_match.group(1)
        source = source[:super_match.start()] + (
            f"{indent}{registration}\n{indent}super.onCreate(savedInstanceState);"
        ) + source[super_match.end():]
    else:
        class_match = re.search(
            r"(?m)(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)",
            source,
        )
        if not class_match:
            raise RuntimeError("Could not locate standard Capacitor BridgeActivity MainActivity.")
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

def patch_project(root: Path) -> bool:
    root = Path(root)
    java_root = root / "android" / "app" / "src" / "main" / "java"
    main_files = list(java_root.rglob("MainActivity.java")) if java_root.exists() else []
    if len(main_files) != 1:
        raise RuntimeError(
            f"Expected exactly one generated MainActivity.java, found {len(main_files)}."
        )
    return patch_main_activity(main_files[0])

if __name__ == "__main__":
    try:
        changed = patch_project(Path(__file__).resolve().parents[1])
    except Exception as error:
        print(f"ERROR: Could not install Salary Pro diagnostics export bridge: {error}", file=sys.stderr)
        raise SystemExit(1)
    print(
        "Salary Pro native diagnostics export bridge: "
        + ("installed/updated" if changed else "already registered")
    )
    print("PASS: JSON export writes locally to Downloads/Salary Pro using Android MediaStore.")
