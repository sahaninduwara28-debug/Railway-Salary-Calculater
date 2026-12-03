// Bundle core Capacitor plugins used by the app shell.
// Google Calendar is intentionally excluded from startup and loaded on demand.
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
window.FirebaseAuthentication = FirebaseAuthentication;

import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
window.BiometricAuth = BiometricAuth;

import { Camera } from '@capacitor/camera';
window.SalaryProCamera = Camera;

import { LocalNotifications } from '@capacitor/local-notifications';
window.SalaryProLocalNotifications = LocalNotifications;
