// Diagnostic stage 2: enable only native Firebase Authentication.
// Biometrics, App Check, camera, notifications, Calendar, speech and TTS remain disabled.
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
window.FirebaseAuthentication = FirebaseAuthentication;
