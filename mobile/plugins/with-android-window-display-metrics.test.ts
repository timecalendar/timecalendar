import { readFixture } from "./fixtures"
import withAndroidWindowDisplayMetrics from "./with-android-window-display-metrics"

const { transformMainActivity } = withAndroidWindowDisplayMetrics
const template = readFixture("MainActivity.kt")

describe("withAndroidWindowDisplayMetrics", () => {
  it("re-publishes the activity density after root view creation and config changes", () => {
    const next = transformMainActivity(template)

    for (const line of [
      "import android.content.res.Configuration",
      "import android.util.DisplayMetrics",
      "import android.view.View",
      "import com.facebook.react.uimanager.DisplayMetricsHolder",
    ]) {
      expect(next.split("\n")).toContain(line)
    }
    expect(next).toContain("override fun setContentView(view: View?) {")
    expect(next).toMatch(
      /super\.onConfigurationChanged\(newConfig\)\n {4}bindWindowDisplayMetrics\(\)/,
    )
    expect(next).toContain("densityDpi = activityMetrics.densityDpi")
  })

  it("is idempotent", () => {
    const once = transformMainActivity(template)
    expect(transformMainActivity(once)).toBe(once)
  })

  it("fails clearly when the import anchor is missing", () => {
    expect(() =>
      transformMainActivity(template.replace("import android.os.Bundle", "")),
    ).toThrow(
      /withAndroidWindowDisplayMetrics: could not find the android.os.Bundle import/,
    )
  })

  it("refuses to compose with another onConfigurationChanged override", () => {
    const withOverride = template.replace(
      "class MainActivity : ReactActivity() {",
      "class MainActivity : ReactActivity() {\n  override fun onConfigurationChanged(newConfig: Configuration) {}",
    )
    expect(() => transformMainActivity(withOverride)).toThrow(
      /already overrides onConfigurationChanged/,
    )
  })
})
