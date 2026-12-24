import type { ExpoConfig } from "expo/config"

import withAndroidGwpAsanOff from "./with-android-gwp-asan-off"

const { disableGwpAsan } = withAndroidGwpAsanOff

const manifestWith = (attributes: Record<string, string> = {}) => ({
  manifest: {
    application: [{ $: { "android:name": ".MainApplication", ...attributes } }],
  },
})

const disabled = manifestWith({ "android:gwpAsanMode": "never" })

describe("withAndroidGwpAsanOff", () => {
  it("turns the checker off and keeps the other attributes", () => {
    expect(disableGwpAsan(manifestWith())).toEqual(disabled)
  })

  it.each(["always", "default"])("replaces the value %s", (value) => {
    expect(
      disableGwpAsan(manifestWith({ "android:gwpAsanMode": value })),
    ).toEqual(disabled)
  })

  it("is idempotent", () => {
    expect(disableGwpAsan(disableGwpAsan(manifestWith()))).toEqual(disabled)
  })

  it.each([{ manifest: {} }, { manifest: { application: [] } }])(
    "fails clearly without an application element (%j)",
    (manifest) => {
      expect(() => disableGwpAsan(manifest)).toThrow(
        /withAndroidGwpAsanOff: could not find <application>/,
      )
    },
  )

  it("registers the Android manifest mod", () => {
    const config = withAndroidGwpAsanOff({
      name: "TimeCalendar",
      slug: "timecalendar",
    }) as ExpoConfig & { mods?: { android?: Record<string, unknown> } }

    expect(config.mods?.android?.manifest).toBeDefined()
  })
})
