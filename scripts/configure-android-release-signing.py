#!/usr/bin/env python3
"""Inject CI-only Android release signing configuration without storing secrets in source."""
from pathlib import Path
import re
import sys

MARKER = "// SALARY_PRO_RELEASE_SIGNING"


def patch_gradle_text(source: str) -> str:
    if MARKER in source:
        return source

    build_types = re.search(r"(?m)^(?P<indent>[ \\t]*)buildTypes\\s*\\{", source)
    if not build_types:
        raise ValueError("Could not find the Android buildTypes block in android/app/build.gradle")

    indent = build_types.group("indent")
    unit = "    "
    signing_block = (
        f"{indent}{MARKER}\\n"
        f"{indent}signingConfigs {{\\n"
        f"{indent}{unit}release {{\\n"
        f'{indent}{unit}{unit}storeFile file(System.getenv("ANDROID_KEYSTORE_FILE"))\\n'
        f'{indent}{unit}{unit}storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")\\n'
        f'{indent}{unit}{unit}keyAlias System.getenv("ANDROID_KEY_ALIAS")\\n'
        f'{indent}{unit}{unit}keyPassword System.getenv("ANDROID_KEY_PASSWORD")\\n'
        f"{indent}{unit}}}\\n"
        f"{indent}}}\\n\\n"
    )
    source = source[:build_types.start()] + signing_block + source[build_types.start():]

    build_types = re.search(r"(?m)^(?P<indent>[ \\t]*)buildTypes\\s*\\{", source)
    tail_start = build_types.end()
    release_block = re.search(r"(?m)^(?P<indent>[ \\t]*)release\\s*\\{", source[tail_start:])
    if not release_block:
        raise ValueError("Could not find a release build type inside buildTypes")

    release_open_end = tail_start + release_block.end()
    release_indent = release_block.group("indent")
    signing_line = f"\\n{release_indent}{unit}signingConfig signingConfigs.release"
    source = source[:release_open_end] + signing_line + source[release_open_end:]
    return source


def main() -> int:
    gradle_file = Path("android/app/build.gradle")
    if not gradle_file.is_file():
        print(f"ERROR: {gradle_file} was not generated.", file=sys.stderr)
        return 1

    required = (
        "ANDROID_KEYSTORE_FILE",
        "ANDROID_KEYSTORE_PASSWORD",
        "ANDROID_KEY_ALIAS",
        "ANDROID_KEY_PASSWORD",
    )
    missing = [name for name in required if not __import__("os").environ.get(name)]
    if missing:
        print("ERROR: Missing release signing environment variables: " + ", ".join(missing), file=sys.stderr)
        return 1

    try:
        original = gradle_file.read_text(encoding="utf-8")
        patched = patch_gradle_text(original)
        gradle_file.write_text(patched, encoding="utf-8")
    except (OSError, ValueError) as error:
        print(f"ERROR: Could not configure release signing: {error}", file=sys.stderr)
        return 1

    print("Configured Android release signing from protected environment variables.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
