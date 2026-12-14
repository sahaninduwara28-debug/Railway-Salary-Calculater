#!/usr/bin/env python3
"""Regression tests for the native Android Developer Diagnostics Downloads bridge."""
from pathlib import Path
import importlib.util
import tempfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "salary_pro_file_export_patch", ROOT / "scripts" / "patch-android-file-export.py"
)
patch = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(patch)

with tempfile.TemporaryDirectory(prefix="salary-pro-file-export-test-") as temp:
    root = Path(temp)
    java = root / "android/app/src/main/java/lk/salarypro/ultimate/MainActivity.java"
    java.parent.mkdir(parents=True)
    java.write_text(
        "package lk.salarypro.ultimate;\n\n"
        "import com.getcapacitor.BridgeActivity;\n"
        "import android.os.Bundle;\n\n"
        "public class MainActivity extends BridgeActivity {\n"
        "    @Override public void onCreate(Bundle savedInstanceState) {\n"
        "        super.onCreate(savedInstanceState);\n"
        "    }\n"
        "}\n",
        encoding="utf-8",
    )

    first = patch.patch_project(root)
    second = patch.patch_project(root)
    main = java.read_text(encoding="utf-8")
    plugin = java.parent / "SalaryProFileExportPlugin.java"
    assert first is True, "The first patch should install the Android file export bridge."
    assert second is False, "The patch should be idempotent."
    assert plugin.is_file(), "Native file export plugin source must be generated."
    assert main.count("registerPlugin(SalaryProFileExportPlugin.class);") == 1
    assert main.count("super.onCreate(savedInstanceState);") == 1

    source = plugin.read_text(encoding="utf-8")
    required = (
        '@CapacitorPlugin(name = "SalaryProFileExport")',
        'public void saveTextFile(PluginCall call)',
        'MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)',
        'Environment.DIRECTORY_DOWNLOADS + "/Salary Pro"',
        'MediaStore.MediaColumns.IS_PENDING',
        'resolver.openOutputStream(savedUri, "w")',
        'resolver.update(savedUri, ready, null, null)',
        'StandardCharsets.UTF_8',
        'Build.VERSION_CODES.Q',
        'application/json',
        '2 * 1024 * 1024',
    )
    for value in required:
        assert value in source, f"Native exporter missing required safety/behavior: {value}"
    assert "WRITE_EXTERNAL_STORAGE" not in source, "Scoped storage must not request broad storage permission."
    assert "READ_EXTERNAL_STORAGE" not in source, "Scoped storage must not request broad storage permission."
    assert 'call.reject("The export filename is invalid.")' in source
    assert 'resolver.delete(savedUri, null, null)' in source, "Failed partial exports must be removed."

print("PASS native JSON exporter registers once and patches MainActivity idempotently")
print("PASS exports use Android scoped Downloads storage without broad storage permissions")
print("PASS filename, MIME type, content size and partial-file cleanup are validated")
