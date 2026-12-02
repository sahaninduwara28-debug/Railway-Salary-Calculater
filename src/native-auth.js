// Calendar + Firebase-auth-only diagnostic bridge.
// Other native plugins are intentionally excluded from this test build.
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { registerPlugin } from '@capacitor/core';

window.FirebaseAuthentication = FirebaseAuthentication;
window.SalaryProCalendarAuth = registerPlugin('SalaryProCalendarAuth');
window.SALARY_PRO_NATIVE_DIAGNOSTICS = {
  firebaseAuthenticationAvailable: !!(FirebaseAuthentication && typeof FirebaseAuthentication.signInWithGoogle === 'function'),
  calendarAuthorizationRegistered: !!(window.SalaryProCalendarAuth && typeof window.SalaryProCalendarAuth.authorize === 'function')
};
