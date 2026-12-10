// Adapted from T3 Code (pingdotgg/t3code, apps/mobile/plugins, MIT License).
const { withMainActivity } = require("expo/config-plugins")

// With `android.predictiveBackGestureEnabled` (enableOnBackInvokedCallback), the
// system back gesture goes through the OnBackPressedDispatcher only. React
// Native 0.88's ReactActivity registers its dispatcher callback on Android 16+
// with targetSdk 36 only (AndroidVersion.isAtLeastTargetSdk36), so on Android
// 13-15 back would bypass JS entirely: no BackHandler, no React Navigation pop.
// This registers the same callback for API 33-35 and guards the template's
// invokeDefaultOnBackPressed against dispatcher recursion.
const PLUGIN = "withAndroidPredictiveBackCompat"

const CALLBACK_PROPERTY = `
  // Routes predictive-back gestures to JS on Android 13-15, where React Native
  // registers no OnBackPressedDispatcher callback of its own (it only does on
  // Android 16+). Registered in onCreate; added by ${PLUGIN}.
  private val predictiveBackCompatCallback = object : OnBackPressedCallback(true) {
    override fun handleOnBackPressed() {
      isEnabled = false
      onBackPressed()
      isEnabled = true
    }
  }
`

const CALLBACK_REGISTRATION = `
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && Build.VERSION.SDK_INT < Build.VERSION_CODES.BAKLAVA) {
      onBackPressedDispatcher.addCallback(this, predictiveBackCompatCallback)
    }`

const INVOKE_DEFAULT_ANCHOR = "override fun invokeDefaultOnBackPressed() {"

// Disable the compat callback during default back handling: the template's
// default path re-enters the dispatcher, which would call it again.
const INVOKE_DEFAULT_WRAPPER = `override fun invokeDefaultOnBackPressed() {
    predictiveBackCompatCallback.isEnabled = false
    try {
      invokeDefaultOnBackPressedLegacy()
    } finally {
      predictiveBackCompatCallback.isEnabled = true
    }
  }

  private fun invokeDefaultOnBackPressedLegacy() {`

function insertAfter(contents, anchor, insertion, description) {
  const index = contents.indexOf(anchor)
  if (index === -1) {
    throw new Error(
      `${PLUGIN}: could not find ${description} in MainActivity — the Expo template changed; update the plugin anchors.`,
    )
  }
  const end = index + anchor.length
  return contents.slice(0, end) + insertion + contents.slice(end)
}

function addImport(contents, importLine) {
  if (contents.split("\n").includes(importLine)) return contents
  return insertAfter(
    contents,
    "import android.os.Bundle",
    `\n${importLine}`,
    "the android.os.Bundle import",
  )
}

function transformMainActivity(contents) {
  if (contents.includes("predictiveBackCompatCallback")) return contents
  if (!contents.includes(INVOKE_DEFAULT_ANCHOR)) {
    throw new Error(
      `${PLUGIN}: could not find invokeDefaultOnBackPressed in MainActivity — the Expo template changed; update the plugin anchors.`,
    )
  }
  let next = addImport(contents, "import android.os.Build")
  next = addImport(next, "import androidx.activity.OnBackPressedCallback")
  next = insertAfter(
    next,
    "class MainActivity : ReactActivity() {",
    CALLBACK_PROPERTY,
    "the MainActivity class declaration",
  )
  next = insertAfter(
    next,
    "super.onCreate(null)",
    CALLBACK_REGISTRATION,
    "the super.onCreate call",
  )
  return next.replace(INVOKE_DEFAULT_ANCHOR, INVOKE_DEFAULT_WRAPPER)
}

function withAndroidPredictiveBackCompat(config) {
  // Without predictive back the legacy onBackPressed path still reaches JS.
  if (config.android?.predictiveBackGestureEnabled !== true) return config
  return withMainActivity(config, (modConfig) => {
    if (modConfig.modResults.language !== "kt") {
      throw new Error(`${PLUGIN}: MainActivity must be Kotlin.`)
    }
    modConfig.modResults.contents = transformMainActivity(
      modConfig.modResults.contents,
    )
    return modConfig
  })
}

withAndroidPredictiveBackCompat.transformMainActivity = transformMainActivity

module.exports = withAndroidPredictiveBackCompat
