// CI toolchain: Gradle 8.10.2; app dependencies and runtime remain unchanged.
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
android {
    namespace = "lk.s14.offlineai"
    compileSdk = 35
    defaultConfig {
        applicationId = "lk.s14.offlineai"
        minSdk = 26
        targetSdk = 35
        versionCode = 3
        versionName = "0.3.0"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}
dependencies {
    // Bundled Latin OCR model: runs on-device without downloading a model at first use.
    implementation("com.google.mlkit:text-recognition:16.0.1")

    // Extract selectable text from digital PDFs locally; scanned drawings use PdfRenderer + ML Kit.
    implementation("com.tom-roush:pdfbox-android:2.0.27.0")
}
