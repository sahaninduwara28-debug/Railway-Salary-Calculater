// Diagnostic bridge: Firebase Authentication plus Calendar native plugin only.
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { registerPlugin } from '@capacitor/core';
window.FirebaseAuthentication = FirebaseAuthentication;
window.SalaryProCalendarAuth = registerPlugin('SalaryProCalendarAuth');
window.SALARY_PRO_NATIVE_DIAGNOSTICS = {
  firebaseAuthenticationAvailable: !!(FirebaseAuthentication && typeof FirebaseAuthentication.signInWithGoogle === 'function'),
  calendarNativePluginEnabledForDiagnostic: true
};
