#!/usr/bin/env python3
"""Apply CI-provided signing values to Capacitor's generated Android Gradle file."""
from pathlib import Path
import re

gradle = Path("android/app/build.gradle")
if not gradle.is_file():
    raise SystemExit("ERROR: android/app/build.gradle was not generated.")
text = gradle.read_text(encoding="utf-8")

if "signingConfigs.salaryProRelease" not in text:
    config = """
    signingConfigs {
        salaryProRelease {
            storeFile file(System.getenv("SALARY_PRO_RELEASE_KEYSTORE"))
            storePassword System.getenv("SALARY_PRO_RELEASE_STORE_PASSWORD")
            keyAlias System.getenv("SALARY_PRO_RELEASE_KEY_ALIAS")
            keyPassword System.getenv("SALARY_PRO_RELEASE_KEY_PASSWORD")
        }
    }

"""
    match = re.search(r"(?m)^(\s*)buildTypes\s*\{", text)
    if not match:
        raise SystemExit("ERROR: Could not find buildTypes block.")
    text = text[:match.start()] + config + text[match.start():]

release = re.search(r"(?m)^(\s*)release\s*\{", text)
if not release:
    raise SystemExit("ERROR: Could not find release build type.")
start = release.end()
if "signingConfig signingConfigs.salaryProRelease" not in text[start:start + 1200]:
    indent = release.group(1) + "    "
    text = text[:start] + "\n" + indent + "signingConfig signingConfigs.salaryProRelease" + text[start:]

gradle.write_text(text, encoding="utf-8")
print("Configured generated Android release build to use the protected CI keystore.")
