// Diagnostic build: intentionally do not import or register optional native plugins.
// This isolates Capacitor core/WebView startup from Firebase, biometrics, camera,
// notifications, Calendar authorization, speech recognition and text-to-speech.
// The production bridge remains unchanged on feature/sally-ai-v2.
window.SALARY_PRO_NATIVE_PLUGINS_DISABLED_FOR_DIAGNOSTICS = true;
