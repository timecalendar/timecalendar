import * as Haptics from "expo-haptics"
import { Platform } from "react-native"

import { haptics } from "@/design"

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
  AndroidHaptics: {
    Segment_Tick: "segment-tick",
    Clock_Tick: "clock-tick",
  },
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: {
    Success: "success",
    Warning: "warning",
    Error: "error",
  },
}))

const mockSelection = Haptics.selectionAsync as jest.Mock
const mockNotification = Haptics.notificationAsync as jest.Mock
const mockImpact = Haptics.impactAsync as jest.Mock

const flush = () => new Promise((resolve) => setImmediate(resolve))

describe("haptics", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("maps each intent to its native feedback", () => {
    haptics.selection()
    haptics.success()
    haptics.warning()
    haptics.error()
    haptics.impactLight()
    haptics.impactMedium()

    expect(mockSelection).toHaveBeenCalledTimes(1)
    expect(mockNotification).toHaveBeenNthCalledWith(1, "success")
    expect(mockNotification).toHaveBeenNthCalledWith(2, "warning")
    expect(mockNotification).toHaveBeenNthCalledWith(3, "error")
    expect(mockImpact).toHaveBeenNthCalledWith(1, "light")
    expect(mockImpact).toHaveBeenNthCalledWith(2, "medium")
  })

  it.each([
    [34, "segment-tick"],
    [33, "clock-tick"],
  ])("ticks across choices on Android API %i", (api, tick) => {
    const version = jest.spyOn(Platform, "Version", "get").mockReturnValue(api)
    haptics.segmentTick()
    version.mockRestore()

    expect(Haptics.performAndroidHapticsAsync).toHaveBeenCalledWith(tick)
  })

  it("drops a rejected native call (simulator, no vibration motor)", async () => {
    mockNotification.mockRejectedValueOnce(new Error("unavailable"))

    expect(() => haptics.success()).not.toThrow()
    await flush()
  })

  it("drops a rejected impact", async () => {
    mockImpact.mockRejectedValueOnce(new Error("unavailable"))

    expect(() => haptics.impactMedium()).not.toThrow()
    await flush()
  })

  it("drops a synchronous native failure", () => {
    mockSelection.mockImplementationOnce(() => {
      throw new Error("native module missing")
    })

    expect(() => haptics.selection()).not.toThrow()
  })
})
