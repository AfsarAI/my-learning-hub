plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.mylearninghub.monitor"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.mylearninghub.monitor"
        minSdk = 26
        targetSdk = 35
        versionCode = 4
        versionName = "1.3.0"
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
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
    // Intentionally zero heavy third-party dependencies to keep APK tiny (~1-2 MB)
    // Uses Android SDK stdlib (UsageStatsManager, NotificationListenerService,
    // AccessibilityService, HttpURLConnection, org.json).
}
