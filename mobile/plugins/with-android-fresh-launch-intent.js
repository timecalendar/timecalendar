// Adapted from T3 Code (pingdotgg/t3code, apps/mobile/plugins, MIT License).
const { withMainActivity } = require("expo/config-plugins")

// Android replays the task's original launch intent — a deep link or a
// notification tap — when the app is reopened from Recents
// (FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) or when the activity is recreated after
// JS already consumed it. Expo Router would then reopen a stale event-details
// screen. The intent is swapped for a plain launcher intent before
// super.onCreate, except for the expo-development-client URL (the dev launcher
// needs it on every recreation) and share intents.
//
// The opposite case: Android stopped the process but kept the task. It recreates
// the activity with the old launch intent, then hands the tapped link or
// notification to onNewIntent, before the activity resumes. In release builds
// expo-updates delays the load, and ReactActivityDelegateWrapper ignores that call
// until the load ends: this can be after the activity resumed, and it is the same
// when a push message already started React without a screen. The new intent then
// becomes the activity's intent, which JS reads when its screen starts. Once the
// app is left, it goes back to a plain launcher intent, because an update reloads
// JS in the same activity and would read it again.
const PLUGIN = "withAndroidFreshLaunchIntent"
const EXTRA_CONSUMED = "fr.samuelprak.timecalendar.LAUNCH_INTENT_CONSUMED"
const STATE_CONSUMED = "fr.samuelprak.timecalendar.STATE_LAUNCH_INTENT_CONSUMED"

const LAUNCH_INTENT_METHODS = `
  // Drops a replayed deep-link or notification intent when launched from Recents
  // or recreated after JS already consumed it; added by ${PLUGIN}.
  private var launchIntentConsumed = false
  private var hasResumed = false

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    val consumed =
      launchIntentConsumed ||
        intent?.getBooleanExtra("${EXTRA_CONSUMED}", false) == true
    outState.putBoolean("${STATE_CONSUMED}", consumed)
  }

  private fun dropReplayedLaunchIntent(savedInstanceState: Bundle?) {
    val currentIntent = intent ?: return
    val launchedFromHistory =
      (currentIntent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0
    val previouslyConsumed =
      savedInstanceState?.getBoolean("${STATE_CONSUMED}", false) == true
    if (!launchedFromHistory && !previouslyConsumed) return
    if (currentIntent.data?.host == "expo-development-client") return
    if (
      currentIntent.action == Intent.ACTION_SEND ||
      currentIntent.action == Intent.ACTION_SEND_MULTIPLE
    ) {
      return
    }
    launchIntentConsumed = true
    setPlainLauncherIntent()
  }

  private fun setPlainLauncherIntent() {
    setIntent(
      Intent(Intent.ACTION_MAIN)
        .addCategory(Intent.CATEGORY_LAUNCHER)
        .putExtra("${EXTRA_CONSUMED}", true),
    )
  }

  override fun onResume() {
    super.onResume()
    hasResumed = true
  }

  override fun onStop() {
    super.onStop()
    // JS has read the intent by now: a later reload must not read it again.
    if (launchIntentConsumed && reactActivityDelegate.reactHost?.currentReactContext != null) {
      setPlainLauncherIntent()
    }
  }

  override fun onNewIntent(intent: Intent) {
    keepNewIntentUntilReactStarts(intent)
    super.onNewIntent(intent)
  }

  private fun keepNewIntentUntilReactStarts(newIntent: Intent) {
    // A running app receives the intent as an event, so it must not be kept as
    // well. Expo sets reactDelegate when its delayed load ends, and drops the
    // events before that, even in a resumed activity with React running.
    val receivesEvents =
      hasResumed &&
        reactDelegate != null &&
        reactActivityDelegate.reactHost?.currentReactContext != null
    if (receivesEvents) return
    if (newIntent.data?.host == "expo-development-client") return
    setIntent(newIntent)
    // JS reads this intent once: neither it nor the launch intent it replaces may
    // come back when the activity is recreated.
    launchIntentConsumed = true
  }
`

const ON_CREATE_ANCHOR = "override fun onCreate(savedInstanceState: Bundle?) {"
const ON_CREATE_CALL = "\n    dropReplayedLaunchIntent(savedInstanceState)"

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
  if (contents.includes("private fun dropReplayedLaunchIntent(")) {
    if (!contents.includes(LAUNCH_INTENT_METHODS)) {
      throw new Error(
        `${PLUGIN}: MainActivity has an older version of this plugin's code; run expo prebuild with --clean.`,
      )
    }
    return contents
  }
  const existing = contents.match(/\bfun\s+(onNewIntent|onResume|onStop)\s*\(/)
  if (existing) {
    throw new Error(
      `${PLUGIN}: MainActivity already has its own ${existing[1]}; merge it with this plugin's own before running expo prebuild.`,
    )
  }
  let next = addImport(contents, "import android.content.Intent")
  next = insertAfter(
    next,
    "class MainActivity : ReactActivity() {",
    LAUNCH_INTENT_METHODS,
    "the MainActivity class declaration",
  )
  return insertAfter(next, ON_CREATE_ANCHOR, ON_CREATE_CALL, "onCreate")
}

function withAndroidFreshLaunchIntent(config) {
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

withAndroidFreshLaunchIntent.transformMainActivity = transformMainActivity

module.exports = withAndroidFreshLaunchIntent
