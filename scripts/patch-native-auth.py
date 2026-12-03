#!/usr/bin/env python3
"""Patch native plugin loading without changing the existing UI/design."""
from pathlib import Path

p = Path("www/index.html")
if not p.exists():
    raise SystemExit("ERROR: www/index.html was not found. Run this from the repository root.")

s = p.read_text(encoding="utf-8")
old = "function getNativeFirebaseAuth(){if(!isNativeCapacitor())return null;if(!nativeFirebaseAuth&&typeof window.Capacitor.registerPlugin==='function')nativeFirebaseAuth=window.Capacitor.registerPlugin('FirebaseAuthentication');return nativeFirebaseAuth}"
new = "function getNativeFirebaseAuth(){if(!isNativeCapacitor())return null;return window.FirebaseAuthentication||null}"

if old in s:
    s = s.replace(old, new, 1)
elif new not in s:
    raise SystemExit("ERROR: Could not find the expected getNativeFirebaseAuth() code. No changes made.")

tag = '<script src="./native-auth.js"></script>'
if tag not in s:
    marker = "<script>\nconst DEFAULTS="
    if marker not in s:
        raise SystemExit("ERROR: Could not find the app's main inline script. No changes made.")
    s = s.replace(marker, tag + "\n" + marker, 1)

loader = """<script>
/* Load the optional Google Calendar native plugin only when the user opens Calendar. */
window.loadSalaryProCalendarPlugin = function () {
  if (window.SalaryProGoogleAuth) return Promise.resolve(window.SalaryProGoogleAuth);
  if (window.__salaryProCalendarPluginLoad) return window.__salaryProCalendarPluginLoad;
  window.__salaryProCalendarPluginLoad = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = './calendar-auth.js';
    script.async = true;
    script.onload = () => {
      if (window.SalaryProGoogleAuth) resolve(window.SalaryProGoogleAuth);
      else reject(new Error('Calendar plugin bundle loaded but did not register SalaryProGoogleAuth.'));
    };
    script.onerror = () => {
      window.__salaryProCalendarPluginLoad = null;
      reject(new Error('Could not load the optional Calendar plugin bundle.'));
    };
    document.head.appendChild(script);
  });
  return window.__salaryProCalendarPluginLoad;
};
</script>"""
if "window.loadSalaryProCalendarPlugin" not in s:
    s = s.replace(tag, tag + "\n" + loader, 1)

old_calendar = "const g=window.SalaryProGoogleAuth;if(!g)throw new Error('Native Google Calendar sign-in plugin is not installed. Rebuild the Android app after syncing dependencies.');"
new_calendar = "const g=await window.loadSalaryProCalendarPlugin();if(!g)throw new Error('Native Google Calendar sign-in plugin is not installed. Rebuild the Android app after syncing dependencies.');"
if old_calendar in s:
    s = s.replace(old_calendar, new_calendar, 1)
elif new_calendar not in s:
    raise SystemExit("ERROR: Could not find the expected native Calendar plugin lookup. No changes made.")

p.write_text(s, encoding="utf-8")
print("Patched app: core plugins load at startup; Calendar plugin loads on demand.")
