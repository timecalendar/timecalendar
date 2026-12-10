import * as Haptics from "expo-haptics"

import { haptics } from "@/design"

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: {
    Success: "success",
    Warning: "warning",
    Error: "error",
  },
}))

const mockSelection = Haptics.selectionAsync as jest.Mock
const mockNotification = Haptics.notificationAsync as jest.Mock

const flush = () => new Promise((resolve) => setImmediate(resolve))

describe("haptics", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("maps each intent to its native feedback", () => {
    haptics.selection()
    haptics.success()
    haptics.warning()

    expect(mockSelection).toHaveBeenCalledTimes(1)
    expect(mockNotification).toHaveBeenNthCalledWith(1, "success")
    expect(mockNotification).toHaveBeenNthCalledWith(2, "warning")
  })

  it("drops a rejected native call (simulator, no vibration motor)", async () => {
    mockNotification.mockRejectedValueOnce(new Error("unavailable"))

    expect(() => haptics.success()).not.toThrow()
    await flush()
  })

  it("drops a synchronous native failure", () => {
    mockSelection.mockImplementationOnce(() => {
      throw new Error("native module missing")
    })

    expect(() => haptics.selection()).not.toThrow()
  })
})
