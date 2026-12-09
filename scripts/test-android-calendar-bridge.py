#!/usr/bin/env python3
"""Unit tests for the generated Android Google Calendar authorization bridge patcher."""
from pathlib import Path
import importlib.util
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "patch_android_calendar", ROOT / "scripts" / "patch-android-calendar.py"
)
PATCHER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PATCHER)

class NativeCalendarPatchTests(unittest.TestCase):
    def make_project(self, root: Path):
        source = root / "android" / "app" / "src" / "main" / "java" / "lk" / "salarypro" / "ultimate"
        source.mkdir(parents=True)
        (source / "MainActivity.java").write_text(
            "package lk.salarypro.ultimate;\n\n"
            "import com.getcapacitor.BridgeActivity;\n\n"
            "public class MainActivity extends BridgeActivity {}\n",
            encoding="utf-8",
        )
        gradle = root / "android" / "app" / "build.gradle"
        gradle.parent.mkdir(parents=True, exist_ok=True)
        gradle.write_text(
            "plugins { id 'com.android.application' }\n"
            "dependencies {\n    implementation project(':capacitor-android')\n}\n",
            encoding="utf-8",
        )
        return source, gradle

    def test_installs_and_registers_plugin(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, gradle = self.make_project(root)
            PATCHER.patch_android_project(root)
            plugin = source / "SalaryProCalendarAuthorizationPlugin.java"
            self.assertTrue(plugin.exists())
            java = plugin.read_text(encoding="utf-8")
            self.assertIn("AuthorizationClient", java)
            self.assertIn("StartIntentSenderForResult", java)
            self.assertIn("calendar.events.owned.readonly", java)
            self.assertNotIn("https://www.googleapis.com/auth/calendar.events.readonly", java)
            self.assertNotIn("https://www.googleapis.com/auth/calendar.readonly", java)
            self.assertNotIn("serverAuthCode", java)
            main = (source / "MainActivity.java").read_text(encoding="utf-8")
            self.assertIn("registerPlugin(SalaryProCalendarAuthorizationPlugin.class);", main)
            self.assertIn("super.onCreate(savedInstanceState);", main)
            self.assertIn("play-services-auth:21.6.0", gradle.read_text(encoding="utf-8"))

    def test_is_idempotent(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, gradle = self.make_project(root)
            PATCHER.patch_android_project(root)
            PATCHER.patch_android_project(root)
            main = (source / "MainActivity.java").read_text(encoding="utf-8")
            self.assertEqual(main.count("registerPlugin(SalaryProCalendarAuthorizationPlugin.class);"), 1)
            self.assertEqual(main.count("super.onCreate(savedInstanceState);"), 1)
            self.assertEqual(gradle.read_text(encoding="utf-8").count("play-services-auth:21.6.0"), 1)

if __name__ == "__main__":
    unittest.main(verbosity=2)
