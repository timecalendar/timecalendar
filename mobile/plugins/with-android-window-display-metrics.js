// Adapted from T3 Code (pingdotgg/t3code, apps/mobile/plugins, MIT License).
const { withMainActivity } = require("expo/config-plugins")

// React Native converts touches and measures text with DisplayMetricsHolder's
// screen density, which it reads from the DISPLAY. The activity can run at a
// different density — split screen on a foldable or tablet (One UI: 321 vs 420
// dpi), an external display — so taps land off target and text is mis-sized.
// Expo's root-view constructor, rotations and ReactHost configuration changes
// all reset the holder, so the activity density is re-published after each.
const PLUGIN = "withAndroidWindowDisplayMetrics"

const DISPLAY_METRICS_METHODS = `
  // Expo constructs the root view after onCreate; its constructor resets
  // metrics. Added by ${PLUGIN}.
  override fun setContentView(view: View?) {
    super.setContentView(view)
    bindWindowDisplayMetrics()
    // After a rotation, ReactRootView's global layout listener resets metrics to
    // the display's. Pre-draw runs after every global layout listener.
    window.decorView.viewTreeObserver.addOnPreDrawListener {
      if (DisplayMetricsHolder.getScreenDisplayMetrics().densityDpi != resources.displayMetrics.densityDpi) {
        bindWindowDisplayMetrics()
      }
      true
    }
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    bindWindowDisplayMetrics()
  }

  private fun bindWindowDisplayMetrics() {
    DisplayMetricsHolder.initDisplayMetrics(this)
    val activityMetrics = resources.displayMetrics
    // Fabric measures text off the main thread; publish the corrected metrics whole.
    DisplayMetricsHolder.setScreenDisplayMetrics(
      DisplayMetrics().apply {
        setTo(DisplayMetricsHolder.getScreenDisplayMetrics())
        density = activityMetrics.density
        densityDpi = activityMetrics.densityDpi
      },
    )
  }
`

const IMPORTS = [
  "import android.content.res.Configuration",
  "import android.util.DisplayMetrics",
  "import android.view.View",
  "import com.facebook.react.uimanager.DisplayMetricsHolder",
]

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
  if (contents.includes("private fun bindWindowDisplayMetrics()")) {
    if (!contents.includes(DISPLAY_METRICS_METHODS)) {
      throw new Error(
        `${PLUGIN}: MainActivity has an older version of this plugin's code; run expo prebuild with --clean.`,
      )
    }
    return contents
  }
  if (contents.includes("override fun onConfigurationChanged(")) {
    // Another mod owns onConfigurationChanged; composing two overrides here
    // would not compile. Fail loudly instead of guessing.
    throw new Error(
      `${PLUGIN}: MainActivity already overrides onConfigurationChanged; extend the plugin to chain into it.`,
    )
  }
  if (contents.includes("override fun setContentView(")) {
    throw new Error(
      `${PLUGIN}: MainActivity already overrides setContentView; extend the plugin to chain into it.`,
    )
  }
  let next = IMPORTS.reduce(addImport, contents)
  next = insertAfter(
    next,
    "class MainActivity : ReactActivity() {",
    DISPLAY_METRICS_METHODS,
    "the MainActivity class declaration",
  )
  return next
}

function withAndroidWindowDisplayMetrics(config) {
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

withAndroidWindowDisplayMetrics.transformMainActivity = transformMainActivity

module.exports = withAndroidWindowDisplayMetrics
