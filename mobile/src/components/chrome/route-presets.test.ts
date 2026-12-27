import {
  modalRoute,
  pageRoute,
  SheetCornerRadius,
  sheetRoute,
  statusBarRoute,
} from "./route-presets"

describe("pageRoute", () => {
  it("enables the large title on iOS only", () => {
    expect(pageRoute({ largeTitle: true, platform: "ios" })).toEqual({
      presentation: "card",
      headerShown: true,
      headerLargeTitleEnabled: true,
      headerBackButtonDisplayMode: "minimal",
    })
    expect(
      pageRoute({ largeTitle: true, platform: "android" })
        .headerLargeTitleEnabled,
    ).toBe(false)
  })

  it("defaults to a compact title", () => {
    expect(pageRoute().headerLargeTitleEnabled).toBe(false)
  })
})

describe("sheetRoute", () => {
  it.each([
    ["large", [1]],
    ["medium", [0.5]],
    ["fit", "fitToContents"],
  ] as const)("presents a %s iOS form sheet", (detent, allowed) => {
    expect(sheetRoute({ detent, platform: "ios" })).toEqual({
      presentation: "formSheet",
      headerShown: true,
      sheetAllowedDetents: allowed,
      sheetGrabberVisible: true,
      sheetCornerRadius: SheetCornerRadius,
    })
  })

  it("keeps the form sheet on iOS when Android asks for a modal", () => {
    expect(
      sheetRoute({ detent: "large", android: "modal", platform: "ios" })
        .presentation,
    ).toBe("formSheet")
  })

  it("opens the Android editor as a full-screen modal", () => {
    expect(
      sheetRoute({ detent: "large", android: "modal", platform: "android" }),
    ).toEqual(modalRoute())
    expect(modalRoute().presentation).toBe("fullScreenModal")
  })

  it("keeps the Android bottom sheet by default", () => {
    expect(sheetRoute({ detent: "medium", platform: "android" })).toMatchObject(
      { presentation: "formSheet", sheetAllowedDetents: [0.5] },
    )
  })

  it("pins the 24pt sheet corner", () => {
    expect(SheetCornerRadius).toBe(24)
  })
})

describe("statusBarRoute", () => {
  it("gives the iPhone light glyphs on the dark theme, and dark ones on the light", () => {
    expect(statusBarRoute("dark", "ios")).toEqual({ statusBarStyle: "light" })
    expect(statusBarRoute("light", "ios")).toEqual({ statusBarStyle: "dark" })
  })

  it("leaves Android to the app's own status bar", () => {
    expect(statusBarRoute("dark", "android")).toEqual({})
  })
})
