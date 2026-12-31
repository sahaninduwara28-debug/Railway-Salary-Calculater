// Separate native Google authentication bridge for Salary Pro Admin.
// This is bundled only into admin/native-auth.js; the Employee APK bridge is unchanged.
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';

window.SalaryProAdminFirebaseAuthentication = FirebaseAuthentication;
