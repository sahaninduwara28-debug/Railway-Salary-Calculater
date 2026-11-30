
// Bundle the Capacitor Firebase Authentication plugin into the WebView.
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
window.FirebaseAuthentication = FirebaseAuthentication;

// Bundle the native Biometric Authentication plugin.
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
window.BiometricAuth = BiometricAuth;

// Bundle the native Camera plugin.
import { Camera } from '@capacitor/camera';
window.SalaryProCamera = Camera;

// Bundle the native Local Notifications plugin.
import { LocalNotifications } from '@capacitor/local-notifications';
window.SalaryProLocalNotifications = LocalNotifications;

// Native Google account picker with server authorization-code support for Calendar.
import { registerPlugin } from '@capacitor/core';
window.SalaryProCalendarAuth = registerPlugin('SalaryProCalendarAuth');
