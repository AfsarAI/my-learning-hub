plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val mlhKeystorePath = System.getenv("MLH_KEYSTORE_PATH")?.trim().orEmpty()
val mlhKeystorePassword = System.getenv("MLH_KEYSTORE_PASSWORD")?.trim().orEmpty()
val mlhKeyAlias = System.getenv("MLH_KEY_ALIAS")?.trim().orEmpty()
val mlhKeyPassword = System.getenv("MLH_KEY_PASSWORD")?.trim().orEmpty()
val hasFixedSigning =
    mlhKeystorePath.isNotEmpty() &&
        mlhKeystorePassword.isNotEmpty() &&
        mlhKeyAlias.isNotEmpty() &&
        mlhKeyPassword.isNotEmpty()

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

    signingConfigs {
        if (hasFixedSigning) {
            create("mlhFixed") {
                storeFile = file(mlhKeystorePath)
                storePassword = mlhKeystorePassword
                keyAlias = mlhKeyAlias
                keyPassword = mlhKeyPassword
                storeType = "PKCS12"
            }
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
            if (hasFixedSigning) {
                signingConfig = signingConfigs.getByName("mlhFixed")
                println("MLH APK signing config: mlhFixed")
            } else {
                println("MLH APK signing config: default debug fallback")
            }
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
