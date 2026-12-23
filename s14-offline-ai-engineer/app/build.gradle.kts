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
        versionCode = 1
        versionName = "0.1.0"
    }
}
