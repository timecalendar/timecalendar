import { Colors } from "@/theme"

import { nativeTabsTheme } from "./native-tabs"

describe("nativeTabsTheme", () => {
  it("leaves the iOS bar to the glass material, tinting only the selection", () => {
    expect(nativeTabsTheme(Colors.light, "ios")).toEqual({
      tintColor: Colors.light.primary,
    })
  })

  it.each(["light", "dark"] as const)(
    "themes the opaque %s Android bar in full",
    (scheme) => {
      const colors = Colors[scheme]
      expect(nativeTabsTheme(colors, "android")).toMatchObject({
        backgroundColor: colors.background,
        tintColor: colors.primary,
        iconColor: { default: colors.textSecondary, selected: colors.primary },
        labelStyle: {
          default: { color: colors.textSecondary },
          selected: { color: colors.text },
        },
      })
    },
  )
})
