const { withAppBuildGradle } = require("expo/config-plugins")

const VERSION_CODE_EXPRESSION =
  "versionCode ((findProperty('android.injected.version.code') ?: System.getenv('MOBILE_RELEASE_BUILD_NUMBER') ?: 1).toString().toInteger())"

const RELEASE_SIGNING_CONFIG = `        release {
            def releaseStoreFile = (findProperty('android.injected.signing.store.file') ?: System.getenv('ANDROID_KEYSTORE_PATH') ?: '').toString().trim()
            if (!releaseStoreFile.isEmpty()) {
                storeFile = file(releaseStoreFile)
                storePassword = (findProperty('android.injected.signing.store.password') ?: System.getenv('ANDROID_KEYSTORE_PASSWORD'))
                keyAlias = (findProperty('android.injected.signing.key.alias') ?: System.getenv('ANDROID_KEY_ALIAS'))
                keyPassword = (findProperty('android.injected.signing.key.password') ?: System.getenv('ANDROID_KEY_PASSWORD'))
            }
        }`

const RELEASE_BUILD_TYPE_SIGNING = `            def hasReleaseSigning = !((findProperty('android.injected.signing.store.file') ?: System.getenv('ANDROID_KEYSTORE_PATH') ?: '').toString().trim().isEmpty())
            signingConfig hasReleaseSigning ? signingConfigs.release : signingConfigs.debug`

function transformAppBuildGradle(contents) {
  let next = contents

  if (!next.includes("MOBILE_RELEASE_BUILD_NUMBER")) {
    const updatedVersion = next.replace(
      /^(\s*)versionCode\s+\d+\s*$/m,
      `$1${VERSION_CODE_EXPRESSION}`,
    )
    if (updatedVersion === next) {
      throw new Error(
        "withAndroidReleaseSigning: could not locate defaultConfig.versionCode in android/app/build.gradle",
      )
    }
    next = updatedVersion
  }

  if (!next.includes("ANDROID_KEYSTORE_PATH")) {
    const signingConfigsPattern =
      /(signingConfigs\s*\{\s*debug\s*\{[\s\S]*?\n\s*\})(\n\s*\})/
    const updatedSigningConfigs = next.replace(
      signingConfigsPattern,
      `$1\n${RELEASE_SIGNING_CONFIG}$2`,
    )
    if (updatedSigningConfigs === next) {
      throw new Error(
        "withAndroidReleaseSigning: could not locate signingConfigs.debug block in android/app/build.gradle",
      )
    }
    next = updatedSigningConfigs

    const releaseSigningPattern =
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)\n\s*signingConfig\s+signingConfigs\.debug/
    const updatedReleaseBuildType = next.replace(
      releaseSigningPattern,
      `$1\n${RELEASE_BUILD_TYPE_SIGNING}`,
    )
    if (updatedReleaseBuildType === next) {
      throw new Error(
        "withAndroidReleaseSigning: could not locate buildTypes.release signingConfig in android/app/build.gradle",
      )
    }
    next = updatedReleaseBuildType
  }

  if (!next.includes("debugSymbolLevel")) {
    // Native debug symbols in the release AAB so Play Console symbolicates
    // native (Hermes / RN / Firebase NDK) crashes and ANRs — parity with the
    // Flutter app (app/android/app/build.gradle `debugSymbolLevel 'FULL'`).
    const releaseBuildTypePattern =
      /(buildTypes\s*\{[\s\S]*?\n([ \t]*)release\s*\{[^\n]*\n)/
    const updatedDebugSymbols = next.replace(
      releaseBuildTypePattern,
      (_match, head, indent) =>
        `${head}${indent}    ndk {\n${indent}        debugSymbolLevel = 'FULL'\n${indent}    }\n`,
    )
    if (updatedDebugSymbols === next) {
      throw new Error(
        "withAndroidReleaseSigning: could not locate buildTypes.release in android/app/build.gradle",
      )
    }
    next = updatedDebugSymbols
  }

  return next
}

function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== "groovy") {
      throw new Error(
        `withAndroidReleaseSigning expects Groovy build.gradle, received ${modConfig.modResults.language}`,
      )
    }
    modConfig.modResults.contents = transformAppBuildGradle(
      modConfig.modResults.contents,
    )
    return modConfig
  })
}

withAndroidReleaseSigning.transformAppBuildGradle = transformAppBuildGradle

module.exports = withAndroidReleaseSigning
