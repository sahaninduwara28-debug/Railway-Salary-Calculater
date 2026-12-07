#!/usr/bin/env python3
"""Fail-closed validation for the isolated Salary Pro Staging Android build."""
from pathlib import Path
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_PROJECT = "salary-pro-staging"
EXPECTED_PROJECT_NUMBER = "938399497375"
EXPECTED_PACKAGE = "lk.salarypro.ultimate.staging"
PRODUCTION_PROJECT = "railway-salary-calculato-1fd86"

def fail(message: str) -> None:
    print(f"ERROR: {message}", file=sys.stderr)
    raise SystemExit(1)

try:
    firebase_ref = json.loads((ROOT / ".firebaserc").read_text(encoding="utf-8"))
    if firebase_ref.get("projects", {}).get("default") != EXPECTED_PROJECT:
        fail(".firebaserc default must point to salary-pro-staging.")

    capacitor = json.loads((ROOT / "capacitor.config.json").read_text(encoding="utf-8"))
    if capacitor.get("appId") != EXPECTED_PACKAGE:
        fail(f"Capacitor appId must be {EXPECTED_PACKAGE}.")
    if "staging" not in str(capacitor.get("appName", "")).lower():
        fail("Capacitor appName must clearly identify this as Staging.")

    html = (ROOT / "www" / "index.html").read_text(encoding="utf-8")
    match = re.search(r"const\s+DEFAULT_FIREBASE_CONFIG\s*=\s*(\{.*?\});", html, re.S)
    if not match:
        fail("Could not locate DEFAULT_FIREBASE_CONFIG in www/index.html.")
    js_config = match.group(1)
    def js_value(key: str) -> str:
        found = re.search(rf"\b{re.escape(key)}\s*:\s*['\"]([^'\"]+)['\"]", js_config)
        return found.group(1) if found else ""
    if js_value("projectId") != EXPECTED_PROJECT:
        fail("Salary Pro Web Firebase config is not pointed at the Staging project.")
    if js_value("authDomain") != "salary-pro-staging.firebaseapp.com":
        fail("Staging authDomain mismatch.")
    if not js_value("apiKey") or not js_value("appId"):
        fail("Staging Web Firebase config is incomplete.")
    if PRODUCTION_PROJECT in html:
        fail("Production Firebase project ID is still present in the Salary Pro web client.")

    google_services_path = ROOT / "google-services.json"
    if not google_services_path.exists():
        fail("Staging google-services.json was not supplied.")
    google_services = json.loads(google_services_path.read_text(encoding="utf-8"))
    project_info = google_services.get("project_info", {})
    if project_info.get("project_id") != EXPECTED_PROJECT:
        fail("google-services.json does not belong to salary-pro-staging.")
    if str(project_info.get("project_number", "")) != EXPECTED_PROJECT_NUMBER:
        fail("google-services.json project number does not match Salary Pro Staging.")
    packages = {
        client.get("client_info", {}).get("android_client_info", {}).get("package_name")
        for client in google_services.get("client", [])
    }
    if EXPECTED_PACKAGE not in packages:
        fail(f"google-services.json must contain Android package {EXPECTED_PACKAGE}.")

    manifest = json.loads((ROOT / "www" / "manifest.webmanifest").read_text(encoding="utf-8"))
    if "staging" not in str(manifest.get("name", "")).lower():
        fail("PWA manifest does not clearly identify this as Staging.")
    sw = (ROOT / "www" / "sw.js").read_text(encoding="utf-8")
    if "salary-pro-staging-shell-" not in sw:
        fail("Staging service-worker cache namespace is missing.")
    if "salary-pro-v3-5-shell-" in sw:
        fail("Production service-worker cache namespace is still present.")
    if "keys.filter(key => key.startsWith('salary-pro-staging-shell-')" not in sw:
        fail("Service-worker cleanup does not target the Staging cache namespace.")

except SystemExit:
    raise
except Exception as exc:
    fail(f"Staging configuration validation failed: {exc}")

print("PASS: Salary Pro web config, Android app identity, Firebase project and service-worker cache are isolated to Staging.")
