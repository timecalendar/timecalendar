import type { TypeRamp as Ramp } from "./typography"

// The ramp is chosen when the module loads, and Jest loads the one of iPhone.
function loadRamp(os: "ios" | "android"): typeof Ramp {
  let ramp: typeof Ramp | undefined
  jest.isolateModules(() => {
    const { Platform } =
      jest.requireActual<typeof import("react-native")>("react-native")
    jest
      .spyOn(Platform, "select")
      .mockImplementation(
        ((spec: Record<string, unknown>) =>
          spec[os] ?? spec["default"]) as typeof Platform.select,
      )
    ramp = jest.requireActual<{ TypeRamp: typeof Ramp }>(
      "./typography",
    ).TypeRamp
  })
  if (ramp === undefined) throw new Error("the ramp did not load")
  return ramp
}

describe("the type ramp", () => {
  it("draws the running texts of Android without the loose tracking of Material", () => {
    const { headline, body, callout, label, footnote } = loadRamp("android")
    expect(headline.style).toMatchObject({ fontSize: 16, letterSpacing: 0.1 })
    expect(body.style).toMatchObject({ fontSize: 16, letterSpacing: 0 })
    expect(callout.style).toMatchObject({ fontSize: 14, letterSpacing: 0 })
    expect(label.style).toMatchObject({ fontSize: 14, letterSpacing: 0 })
    expect(footnote.style).toMatchObject({ fontSize: 12, letterSpacing: 0.1 })
  })

  it("keeps a label stronger than the text beside it, in medium on Android", () => {
    const android = loadRamp("android")
    expect(android.label.style.fontWeight).toBe(500)
    expect(android.callout.style.fontWeight).toBe(400)
    expect(loadRamp("ios").label.style.fontWeight).toBe(600)
  })

  it("leaves the tracking of iPhone to its font", () => {
    for (const step of Object.values(loadRamp("ios")))
      expect(step.style).not.toHaveProperty("letterSpacing")
  })
})
