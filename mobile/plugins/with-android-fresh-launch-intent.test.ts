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
    expect(
      next.indexOf("dropReplayedLaunchIntent(savedInstanceState)"),
    ).toBeLessThan(next.indexOf("super.onCreate(null)"))
  })

  it("keeps the expo-development-client launcher URL", () => {
    expect(transformMainActivity(template)).toContain(
      'if (currentIntent.data?.host == "expo-development-client") return',
    )
  })

  describe("onNewIntent", () => {
    const next = transformMainActivity(template)
    const body = (signature: string) =>
      next.split(`${signature} {\n`)[1]?.split("\n  }\n")[0]
    const keep = body(
      "private fun keepNewIntentUntilReactStarts(newIntent: Intent)",
    )

    it("keeps the new intent before super.onNewIntent", () => {
      expect(body("override fun onNewIntent(intent: Intent)")).toBe(
        "    keepNewIntentUntilReactStarts(intent)\n    super.onNewIntent(intent)",
      )
    })

    it("only skips a running app and the dev launcher, so an intent without an address is kept", () => {
      const lines = keep?.split("\n").map((line: string) => line.trim())
      const kept = lines?.indexOf("setIntent(newIntent)") ?? -1

      expect(kept).toBeGreaterThan(-1)
      expect(
        lines?.slice(0, kept).filter((l: string) => l.includes("return")),
      ).toEqual([
        "if (receivesEvents) return",
        'if (newIntent.data?.host == "expo-development-client") return',
      ])
    })

    it("marks the kept intent so that a later recreation does not replay it", () => {
      expect(keep).toMatch(
        /setIntent\(newIntent\)[^]*launchIntentConsumed = true$/,
      )
    })

    it("skips a running app only when it resumed, Expo finished loading and React runs", () => {
      const condition = keep
        ?.split("val receivesEvents =")[1]
        ?.split("if (receivesEvents) return")[0]
        ?.split("&&")
        .map((part: string) => part.trim())

      expect(condition).toEqual([
        "hasResumed",
        "reactDelegate != null",
        "reactActivityDelegate.reactHost?.currentReactContext != null",
      ])
    })

    it("counts as resumed only after onResume", () => {
      expect(next.match(/hasResumed = /g)).toHaveLength(2)
      expect(next).toContain("private var hasResumed = false")
      expect(body("override fun onResume()")).toBe(
        "    super.onResume()\n    hasResumed = true",
      )
    })

    it("puts a plain launcher intent back when the app is left, so that a reload does not replay the link", () => {
      expect(body("override fun onStop()")).toMatch(
        /^ {4}super\.onStop\(\)\n[^]*if \(launchIntentConsumed && reactActivityDelegate\.reactHost\?\.currentReactContext != null\) \{\n {6}setPlainLauncherIntent\(\)\n {4}\}$/,
      )
      expect(body("private fun setPlainLauncherIntent()")).toMatch(
        /setIntent\(\n {6}Intent\(Intent\.ACTION_MAIN\)/,
      )
    })

    it.each(["onNewIntent(intent: Intent?)", "onResume()", "onStop()"])(
      "fails clearly when the template already has its own %s",
      (signature) => {
        const withOwnMethod = template.replace(
          "class MainActivity : ReactActivity() {",
          `class MainActivity : ReactActivity() {\n  public override fun ${signature} {}\n`,
        )
        expect(() => transformMainActivity(withOwnMethod)).toThrow(
          `withAndroidFreshLaunchIntent: MainActivity already has its own ${signature.split("(")[0]};`,
        )
      },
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

  it("refuses its own code from before it kept new intents", () => {
    const current = transformMainActivity(template)
    const start = current.indexOf("\n  override fun onNewIntent(")
    const end = current.indexOf("  override fun onCreate(")
    const beforeOnNewIntent = current.slice(0, start) + current.slice(end)

    expect(beforeOnNewIntent).not.toContain("onNewIntent")
    expect(() => transformMainActivity(beforeOnNewIntent)).toThrow(
      /older version/,
    )
  })
})
