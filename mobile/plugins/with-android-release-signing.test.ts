import withAndroidReleaseSigning from "./with-android-release-signing"

const { transformAppBuildGradle } = withAndroidReleaseSigning

const SAMPLE_BUILD_GRADLE = `android {
    namespace 'fr.samuelprak.timecalendar'
    defaultConfig {
        applicationId 'fr.samuelprak.timecalendar'
        minSdkVersion rootProject.ext.minSdkVersion
        targetSdkVersion rootProject.ext.targetSdkVersion
        versionCode 1
        versionName "4.0.0"
    }
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            signingConfig signingConfigs.debug
            minifyEnabled false
        }
    }
}
`

describe("withAndroidReleaseSigning", () => {
  it("wires AGP-safe versionCode and release keystore signing with debug fallback", () => {
    const transformed = transformAppBuildGradle(SAMPLE_BUILD_GRADLE)

    expect(transformed).toContain(
      "versionCode ((findProperty('android.injected.version.code') ?: System.getenv('MOBILE_RELEASE_BUILD_NUMBER') ?: 1).toString().toInteger())",
    )
    expect(transformed).toContain("ANDROID_KEYSTORE_PATH")
    expect(transformed).toContain("ANDROID_KEYSTORE_PASSWORD")
    expect(transformed).toContain("ANDROID_KEY_ALIAS")
    expect(transformed).toContain("ANDROID_KEY_PASSWORD")
    expect(transformed).toContain("android.injected.signing.store.file")
    expect(transformed).toContain(
      "signingConfig hasReleaseSigning ? signingConfigs.release : signingConfigs.debug",
    )
    // Debug buildType must stay on signingConfigs.debug.
    expect(transformed).toMatch(
      /buildTypes\s*\{\s*debug\s*\{\s*signingConfig signingConfigs\.debug/,
    )
  })

  it("is idempotent when applied twice", () => {
    const once = transformAppBuildGradle(SAMPLE_BUILD_GRADLE)
    const twice = transformAppBuildGradle(once)
    expect(twice).toBe(once)
  })
})

describe("withAndroidReleaseSigning native debug symbols", () => {
  it("ships FULL native debug symbols in release builds only", () => {
    const transformed = transformAppBuildGradle(SAMPLE_BUILD_GRADLE)

    expect(transformed).toMatch(
      /release\s*\{\s*ndk\s*\{\s*debugSymbolLevel = 'FULL'\s*\}/,
    )
    expect(transformed.match(/debugSymbolLevel/g)).toHaveLength(1)
    expect(transformed).not.toMatch(
      /debug\s*\{\s*signingConfig signingConfigs\.debug\s*ndk/,
    )
  })

  it("fails loudly when the release build type is missing", () => {
    const alreadySigned = `// MOBILE_RELEASE_BUILD_NUMBER ANDROID_KEYSTORE_PATH
android {
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
    }
}
`
    expect(() => transformAppBuildGradle(alreadySigned)).toThrow(
      /could not locate buildTypes\.release/,
    )
  })
})
