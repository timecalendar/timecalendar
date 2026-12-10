import { readFixture } from "./fixtures"
import withAndroidFreshLaunchIntent from "./with-android-fresh-launch-intent"

const { transformMainActivity } = withAndroidFreshLaunchIntent
const template = readFixture("MainActivity.kt")

describe("withAndroidFreshLaunchIntent", () => {
  it("drops a replayed launch intent before super.onCreate", () => {
    const next = transformMainActivity(template)

    expect(next).toContain("import android.content.Intent")
    expect(next).toContain("Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY")
    expect(next).toMatch(
      /override fun onCreate\(savedInstanceState: Bundle\?\) \{\n {4}dropReplayedLaunchIntent\(savedInstanceState\)/,
    )
    expect(next.indexOf("dropReplayedLaunchIntent(savedInstanceState)")).toBeLessThan(
      next.indexOf("super.onCreate(null)"),
    )
  })

  it("keeps the expo-development-client launcher URL", () => {
    expect(transformMainActivity(template)).toContain(
      'if (currentIntent.data?.host == "expo-development-client") return',
    )
  })

  it("is idempotent", () => {
    const once = transformMainActivity(template)
    expect(transformMainActivity(once)).toBe(once)
  })

  it("fails clearly when the onCreate anchor is missing", () => {
    const withoutOnCreate = template.replace(
      "override fun onCreate(savedInstanceState: Bundle?) {",
      "override fun onStart() {",
    )
    expect(() => transformMainActivity(withoutOnCreate)).toThrow(
      /withAndroidFreshLaunchIntent: could not find onCreate in MainActivity/,
    )
  })

  it("fails clearly when the class declaration anchor is missing", () => {
    expect(() =>
      transformMainActivity(
        template.replace("class MainActivity : ReactActivity() {", ""),
      ),
    ).toThrow(/could not find the MainActivity class declaration/)
  })

  it("refuses to patch over an older version of its own code", () => {
    const stale = transformMainActivity(template).replace(
      "if (!launchedFromHistory && !previouslyConsumed) return",
      "if (!launchedFromHistory) return",
    )
    expect(() => transformMainActivity(stale)).toThrow(/older version/)
  })
})
