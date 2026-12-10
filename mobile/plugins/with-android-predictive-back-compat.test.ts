import type { ExpoConfig } from "expo/config"

import { readFixture } from "./fixtures"
import withAndroidPredictiveBackCompat from "./with-android-predictive-back-compat"

const { transformMainActivity } = withAndroidPredictiveBackCompat
const template = readFixture("MainActivity.kt")

describe("withAndroidPredictiveBackCompat", () => {
  it("registers the JS back callback on Android 13-15 after super.onCreate", () => {
    const next = transformMainActivity(template)

    expect(next).toContain("import androidx.activity.OnBackPressedCallback")
    expect(next).toMatch(
      /super\.onCreate\(null\)\n {4}if \(Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.TIRAMISU && Build\.VERSION\.SDK_INT < Build\.VERSION_CODES\.BAKLAVA\) \{\n {6}onBackPressedDispatcher\.addCallback\(this, predictiveBackCompatCallback\)/,
    )
  })

  it("guards the template's default back handling against recursion", () => {
    const next = transformMainActivity(template)

    expect(next).toContain("private fun invokeDefaultOnBackPressedLegacy() {")
    expect(next).toMatch(
      /override fun invokeDefaultOnBackPressed\(\) \{\n {4}predictiveBackCompatCallback\.isEnabled = false/,
    )
    // The template's body now lives in the legacy method, unchanged.
    expect(next).toContain("if (!moveTaskToBack(false)) {")
  })

  it("is idempotent", () => {
    const once = transformMainActivity(template)
    expect(transformMainActivity(once)).toBe(once)
  })

  it("fails clearly when invokeDefaultOnBackPressed is missing", () => {
    expect(() =>
      transformMainActivity(
        template.replace("override fun invokeDefaultOnBackPressed() {", ""),
      ),
    ).toThrow(
      /withAndroidPredictiveBackCompat: could not find invokeDefaultOnBackPressed/,
    )
  })

  it("fails clearly when super.onCreate is missing", () => {
    expect(() =>
      transformMainActivity(template.replace("super.onCreate(null)", "")),
    ).toThrow(/could not find the super.onCreate call/)
  })

  it("leaves the config untouched while predictive back is off", () => {
    const config: ExpoConfig = {
      name: "TimeCalendar",
      slug: "timecalendar",
      android: { predictiveBackGestureEnabled: false },
    }
    expect(withAndroidPredictiveBackCompat(config)).toBe(config)
  })
})
