// CI toolchain: Gradle 8.10.2; app dependencies and runtime remain unchanged.
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val s14SigningStorePath = System.getenv("S14_KEYSTORE_PATH")
val s14SigningStorePassword = System.getenv("S14_KEYSTORE_PASSWORD")
val s14SigningKeyAlias = System.getenv("S14_KEY_ALIAS")
val s14SigningKeyPassword = System.getenv("S14_KEY_PASSWORD")

android {
    namespace = "lk.s14.offlineai"
    compileSdk = 35
    defaultConfig {
        applicationId = "lk.s14.offlineai.beta"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.7.0-beta1"
        ndk { abiFilters += listOf("arm64-v8a") }
        externalNativeBuild {
            cmake { cppFlags += listOf("-std=c++17", "-O3") }
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    signingConfigs {
        if (!s14SigningStorePath.isNullOrBlank()) {
            create("s14BetaRelease") {
                storeFile = file(s14SigningStorePath)
                storePassword = s14SigningStorePassword
                keyAlias = s14SigningKeyAlias
                keyPassword = s14SigningKeyPassword
            }
        }
    }
    buildTypes {
        getByName("debug") {
            applicationIdSuffix = ".debug"
        }
        getByName("release") {
            isMinifyEnabled = false
            if (!s14SigningStorePath.isNullOrBlank()) {
                signingConfig = signingConfigs.getByName("s14BetaRelease")
            }
        }
    }
    externalNativeBuild {
        cmake { path = file("src/main/cpp/CMakeLists.txt"); version = "3.22.1" }
    }
}
dependencies {
    // Bundled Latin OCR model: runs on-device without downloading a model at first use.
    implementation("com.google.mlkit:text-recognition:16.0.1")

    // Extract selectable text from digital PDFs locally; scanned drawings use PdfRenderer + ML Kit.
    implementation("com.tom-roush:pdfbox-android:2.0.27.0")

    // Optional Sinhala script OCR engine; traineddata is imported locally by the user.
    implementation("cz.adaptech.tesseract4android:tesseract4android:4.9.0")
    implementation("androidx.biometric:biometric:1.1.0")
    // QR generation/decoding is fully local; no camera or network permission required.
    implementation("com.google.zxing:core:3.5.3")

    testImplementation("junit:junit:4.13.2")
}
