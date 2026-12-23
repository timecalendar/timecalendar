const { withAndroidManifest } = require("expo/config-plugins")

// Turns off GWP-ASan, the memory checker that Android 14+ runs on about 1% of
// the launches of an app that does not choose. On x86_64 such a launch can
// freeze for good: react-native-worklets compiles JS on the main thread, Hermes
// frees a sampled block on its own stack, and the checker crashes while it walks
// that stack, because Hermes is built there without frame pointers. Crashlytics
// then calls fork(), which waits for the lock the checker still holds.
// https://github.com/facebook/hermes/issues/2225
// https://github.com/software-mansion/react-native-reanimated/issues/10960
//
// Check at each Expo SDK, React Native or worklets upgrade. Remove this plugin
// when Hermes ships x86_64 with frame pointers, or worklets no longer compiles
// on the main thread, AND 0 of 50 cold starts freeze on a rooted Android 14
// x86_64 emulator after:
//   adb shell setprop libc.debug.gwp_asan.process_sampling.<application id> 1
// The property wins over the manifest, so the test works with this plugin on.
const PLUGIN = "withAndroidGwpAsanOff"

function disableGwpAsan(manifest) {
  const application = manifest.manifest.application?.[0]
  if (!application) {
    throw new Error(
      `${PLUGIN}: could not find <application> in AndroidManifest.xml.`,
    )
  }
  application.$ = { ...application.$, "android:gwpAsanMode": "never" }
  return manifest
}

function withAndroidGwpAsanOff(config) {
  return withAndroidManifest(config, (modConfig) => {
    modConfig.modResults = disableGwpAsan(modConfig.modResults)
    return modConfig
  })
}

withAndroidGwpAsanOff.disableGwpAsan = disableGwpAsan

module.exports = withAndroidGwpAsanOff
