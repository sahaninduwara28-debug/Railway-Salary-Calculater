// Salary Pro native Firebase Authentication bridge.
// Import the official plugin proxy, then fall back to Capacitor's runtime registry
// if the module proxy is not exposed as expected in the Android WebView.
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';

const cap = window.Capacitor || null;
let plugin = FirebaseAuthentication || null;
let registrationSource = plugin ? 'module-import' : 'unavailable';

if ((!plugin || typeof plugin.signInWithGoogle !== 'function') &&
    cap && typeof cap.registerPlugin === 'function') {
  try {
    const registered = cap.registerPlugin('FirebaseAuthentication');
    if (registered && typeof registered.signInWithGoogle === 'function') {
      plugin = registered;
      registrationSource = 'capacitor-registerPlugin-fallback';
    }
  } catch (error) {
    registrationSource = 'registration-error';
  }
}

window.FirebaseAuthentication = plugin;
window.SALARY_PRO_NATIVE_AUTH_DIAGNOSTICS = {
  bridgeScriptLoaded: true,
  capacitorGlobalPresent: !!cap,
  nativePlatform: !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()),
  importedPluginPresent: !!FirebaseAuthentication,
  pluginPresent: !!plugin,
  signInWithGoogleAvailable: !!(plugin && typeof plugin.signInWithGoogle === 'function'),
  registrationSource
};
