#!/usr/bin/env python3
"""Regression tests for the read-only Gemini Nano Android availability bridge patcher."""
from pathlib import Path
import importlib.util
import tempfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "salary_pro_gemini_nano_patch",
    ROOT / "scripts" / "patch-android-gemini-nano.py",
)
patch = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(patch)

with tempfile.TemporaryDirectory(prefix="salary-pro-gemini-nano-") as temp:
    root = Path(temp)
    java_dir = root / "android/app/src/main/java/lk/salarypro/ultimate"
    java_dir.mkdir(parents=True)
    main = java_dir / "MainActivity.java"
    main.write_text(
        "package lk.salarypro.ultimate;\n\n"
        "import com.getcapacitor.BridgeActivity;\n\n"
        "public class MainActivity extends BridgeActivity {}\n",
        encoding="utf-8",
    )
    gradle = root / "android/app/build.gradle"
    gradle.parent.mkdir(parents=True, exist_ok=True)
    gradle.write_text(
        "plugins { id 'com.android.application' }\n"
        "dependencies {\n"
        "    implementation project(':capacitor-android')\n"
        "}\n",
        encoding="utf-8",
    )

    first_plugin, first_gradle = patch.patch_android_project(root)
    second_plugin, second_gradle = patch.patch_android_project(root)

    assert first_plugin is True
    assert first_gradle is True
    assert second_plugin is False
    assert second_gradle is False

    plugin = java_dir / "SalaryProGeminiNanoPlugin.java"
    assert plugin.is_file()
    source = plugin.read_text(encoding="utf-8")
    required = (
        '@CapacitorPlugin(name = "SalaryProGeminiNano")',
        "public void checkAvailability(PluginCall call)",
        "Generation.INSTANCE.getClient()",
        "GenerativeModelFutures.from",
        "model.checkStatus()",
        "FeatureStatus.AVAILABLE",
        "FeatureStatus.DOWNLOADABLE",
        "FeatureStatus.DOWNLOADING",
        "FeatureStatus.UNAVAILABLE",
        "Build.VERSION.SDK_INT < Build.VERSION_CODES.O",
        "androidApiLevel",
        "deviceModel",
    )
    for value in required:
        assert value in source, "Native bridge missing required availability behavior: " + value

    forbidden = (
        ".download(",
        ".generateContent(",
        ".generateContentStream(",
        "Prompt(",
        "state.entries",
        "state.history",
        "salaryProVault",
        "Firebase",
        "HttpURLConnection",
        "OkHttpClient",
    )
    for value in forbidden:
        assert value not in source, "Status-only bridge must not contain: " + value

    main_text = main.read_text(encoding="utf-8")
    assert main_text.count("registerPlugin(SalaryProGeminiNanoPlugin.class);") == 1
    assert main_text.count("super.onCreate(savedInstanceState);") == 1

    gradle_text = gradle.read_text(encoding="utf-8")
    assert gradle_text.count(patch.GENAI_DEPENDENCY) == 1

print("PASS Gemini Nano status-only Android plugin is generated and registered once.")
print("PASS patcher is idempotent and adds only the pinned GenAI Prompt dependency.")
print("PASS no model download, prompt inference, network client, or app-data access is included.")
