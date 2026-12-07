#!/usr/bin/env python3
"""Regression test for the Android release-signing Gradle patch."""
import runpy

patch_gradle_text = runpy.run_path("scripts/configure-android-release-signing.py")["patch_gradle_text"]

fixture = """plugins {
    id 'com.android.application'
}

android {
    namespace 'lk.salarypro.ultimate'
    buildTypes {
        release {
            minifyEnabled false
        }
    }
}
"""

patched = patch_gradle_text(fixture)
assert "signingConfigs {" in patched
assert 'storeFile file(System.getenv("ANDROID_KEYSTORE_FILE"))' in patched
assert 'storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")' in patched
assert "keyAlias System.getenv(\"ANDROID_KEY_ALIAS\")" in patched
assert "keyPassword System.getenv(\"ANDROID_KEY_PASSWORD\")" in patched
assert "signingConfig signingConfigs.release" in patched
assert patch_gradle_text(patched) == patched, "patch must be idempotent"
assert "storePassword \"password\"" not in patched
print("Android release-signing configuration tests passed.")
