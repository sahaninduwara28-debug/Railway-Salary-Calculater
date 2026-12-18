
// Bundle the Capacitor Firebase Authentication plugin into the WebView.
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
window.FirebaseAuthentication = FirebaseAuthentication;

// Bridge native App Check tokens into the Firebase JS SDK CustomProvider.
import { FirebaseAppCheck } from '@capacitor-firebase/app-check';
window.FirebaseAppCheck = FirebaseAppCheck;

// Bundle the native Biometric Authentication plugin.
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
window.BiometricAuth = BiometricAuth;

// Bundle the native Camera plugin.
import { Camera } from '@capacitor/camera';
window.SalaryProCamera = Camera;

// Bundle the native Local Notifications plugin.
import { LocalNotifications } from '@capacitor/local-notifications';
window.SalaryProLocalNotifications = LocalNotifications;

// Firebase Cloud Messaging for release announcements on Android.
import { FirebaseMessaging } from '@capacitor-firebase/messaging';
window.SalaryProFirebaseMessaging = FirebaseMessaging;

// Bundle native Android/iOS speech recognition for Sally voice input.
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
window.SalaryProSpeechRecognition = SpeechRecognition;

// Bundle native Android/iOS text-to-speech for Sally's spoken replies.
import { TextToSpeech } from '@capacitor-community/text-to-speech';
window.SalaryProTextToSpeech = TextToSpeech;

// Android Calendar permission is handled on-device by Google Play services AuthorizationClient.
import { registerPlugin } from '@capacitor/core';
window.SalaryProCalendarAuthorization = registerPlugin('SalaryProCalendarAuthorization');

// Native, checksum-verified Android APK updater (system installer confirmation remains required).
window.SalaryProUpdater = registerPlugin('SalaryProUpdater');

// Read-only on-device Gemini Nano availability probe for Sally.
window.SalaryProGeminiNano = registerPlugin('SalaryProGeminiNano');
