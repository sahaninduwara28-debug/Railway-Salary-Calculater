// Diagnostic bridge: Firebase Authentication only.
// Google Calendar's custom native Android plugin is intentionally disabled.
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
window.FirebaseAuthentication = FirebaseAuthentication;
window.SALARY_PRO_NATIVE_DIAGNOSTICS = {
  firebaseAuthenticationAvailable: !!(FirebaseAuthentication && typeof FirebaseAuthentication.signInWithGoogle === 'function'),
  calendarNativePluginDisabledForDiagnostic: true
};
