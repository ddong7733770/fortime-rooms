plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

android {
    namespace = "kr.fortime.rooms"
    compileSdk = 36
    defaultConfig {
        applicationId = "kr.fortime.rooms.test"
        minSdk = 28
        targetSdk = 36
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "0.1.$versionCode"
        // 앱이 여는 주소. fortime.kr로 옮길 때 여기만 바꿉니다
        buildConfigField("String", "SITE", "\"https://fortime-rooms.d7733770.workers.dev\"")
    }
    buildFeatures { buildConfig = true }
    // 시험 설치 전용 서명입니다. 스토어에 올릴 때는 공개되지 않은 새 서명을 씁니다
    signingConfigs { create("tester") { storeFile = file("../test.keystore"); storePassword = "fortime-test"; keyAlias = "test"; keyPassword = "fortime-test" } }
    buildTypes { debug { signingConfig = signingConfigs.getByName("tester") } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.9.2")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.health.connect:connect-client:1.1.0")
    testImplementation("junit:junit:4.13.2")
}
