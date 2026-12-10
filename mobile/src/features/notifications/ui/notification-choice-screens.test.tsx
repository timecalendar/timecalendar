import { fireEvent, render } from "@testing-library/react-native"
import { router } from "expo-router"

import { haptics } from "@/design"
import { useNotificationPreferences } from "@/features/notifications/data"
import { usePlatform } from "@/test-support/platform"

import { NotificationDaysAheadScreen } from "./notification-days-ahead-screen"
import { NotificationDaysCustomScreen } from "./notification-days-custom-screen"
import { NotificationFrequencyScreen } from "./notification-frequency-screen"

jest.mock("expo-router", () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    canDismiss: jest.fn(() => true),
    dismissTo: jest.fn(),
  },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))
jest.mock("@/design/haptics", () => ({
  haptics: { selection: jest.fn(), success: jest.fn(), error: jest.fn() },
}))
jest.mock("@/features/notifications/data")

const mockUseNotificationPreferences = useNotificationPreferences as jest.Mock
const mockBack = router.back as jest.Mock
const mockPush = router.push as jest.Mock
const mockDismissTo = router.dismissTo as jest.Mock
const mockCanDismiss = router.canDismiss as jest.Mock
const setFrequency = jest.fn()
const setNbDaysAhead = jest.fn()

function mockPrefs(overrides: Record<string, unknown> = {}) {
  mockUseNotificationPreferences.mockReturnValue({
    frequency: "immediately",
    nbDaysAhead: 7,
    isActive: true,
    setFrequency,
    setNbDaysAhead,
    setIsActive: jest.fn(),
    status: { state: "acknowledged" },
    retry: jest.fn(),
    ...overrides,
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  mockPrefs()
})

describe("iOS notification choice screens", () => {
  usePlatform("ios")

  it.each(["immediately", "hourly", "daily"] as const)(
    "selects and commits %s once",
    async (frequency) => {
      mockPrefs({ frequency })
      const view = await render(<NotificationFrequencyScreen />)
      expect(
        view.getByTestId(`notifications-frequency-choice-${frequency}`).props
          .accessibilityState.selected,
      ).toBe(true)
      await fireEvent.press(
        view.getByTestId(`notifications-frequency-choice-${frequency}`),
      )
      expect(setFrequency).toHaveBeenCalledTimes(1)
      expect(setFrequency).toHaveBeenCalledWith(frequency)
      expect(mockBack).toHaveBeenCalledTimes(1)
    },
  )

  it.each([1, 3, 7, 14, 30])(
    "selects preset %i instead of Custom",
    async (days) => {
      mockPrefs({ nbDaysAhead: days })
      const view = await render(<NotificationDaysAheadScreen />)
      expect(
        view.getByTestId(`notifications-days-choice-${days}`).props
          .accessibilityState.selected,
      ).toBe(true)
      expect(
        view.getByTestId("notifications-days-choice-custom").props
          .accessibilityState.selected,
      ).toBe(false)
    },
  )

  it.each([2, 12, 29])(
    "shows saved Custom value %i without writing",
    async (days) => {
      mockPrefs({ nbDaysAhead: days })
      const view = await render(<NotificationDaysAheadScreen />)
      expect(
        view.getByTestId("notifications-days-choice-custom").props
          .accessibilityState.selected,
      ).toBe(true)
      expect(view.getByText(`Custom (${days} days)`)).toBeTruthy()
      expect(setNbDaysAhead).not.toHaveBeenCalled()
    },
  )

  it("opens Custom without writing and commits presets immediately", async () => {
    const view = await render(<NotificationDaysAheadScreen />)
    await fireEvent.press(view.getByTestId("notifications-days-choice-custom"))
    expect(mockPush).toHaveBeenCalledWith("/notification-days-custom")
    expect(setNbDaysAhead).not.toHaveBeenCalled()

    await fireEvent.press(view.getByTestId("notifications-days-choice-14"))
    expect(setNbDaysAhead).toHaveBeenCalledWith(14)
    expect(mockBack).toHaveBeenCalledTimes(1)
  })

  it("keeps an invalid custom sheet open and commits one valid Done", async () => {
    mockPrefs({ nbDaysAhead: 12 })
    const view = await render(<NotificationDaysCustomScreen />)
    await fireEvent.changeText(
      view.getByTestId("notifications-custom-field"),
      "31",
    )
    await fireEvent.press(view.getByLabelText("Done"))
    expect(setNbDaysAhead).not.toHaveBeenCalled()
    expect(view.getByText("Enter a number from 1 to 30.")).toBeTruthy()
    expect(haptics.error).toHaveBeenCalledTimes(1)
    expect(mockBack).not.toHaveBeenCalled()
    expect(mockDismissTo).not.toHaveBeenCalled()

    await fireEvent.changeText(
      view.getByTestId("notifications-custom-field"),
      "1",
    )
    await fireEvent.press(view.getByLabelText("Done"))
    expect(setNbDaysAhead).toHaveBeenCalledTimes(1)
    expect(setNbDaysAhead).toHaveBeenCalledWith(1)
    expect(haptics.success).toHaveBeenCalledTimes(1)
    // Back to Notification Settings, not stranded on Days Ahead.
    expect(mockDismissTo).toHaveBeenCalledWith("/notification-settings")
    expect(mockBack).not.toHaveBeenCalled()
  })

  it("pops a deep-linked custom sheet that has nothing beneath", async () => {
    mockCanDismiss.mockReturnValueOnce(false)
    const view = await render(<NotificationDaysCustomScreen />)
    await fireEvent.press(view.getByLabelText("Done"))
    expect(setNbDaysAhead).toHaveBeenCalledWith(7)
    expect(mockBack).toHaveBeenCalledTimes(1)
  })

  it("keeps Cancel and Done in the sheet bar with a day stepper in the form", async () => {
    mockPrefs({ nbDaysAhead: 12 })
    const view = await render(<NotificationDaysCustomScreen />)
    expect(view.getByTestId("toolbar-button-checkmark").props.variant).toBe(
      "prominent",
    )
    expect(
      view.getByTestId("notifications-custom-field-stepper").props
        .accessibilityLabel,
    ).toBe("12 days")
    expect(view.queryByText("Custom days ahead")).toBeNull()
  })

  it("ticks a selection haptic only on a changed choice", async () => {
    const view = await render(<NotificationFrequencyScreen />)
    await fireEvent.press(
      view.getByTestId("notifications-frequency-choice-immediately"),
    )
    expect(haptics.selection).not.toHaveBeenCalled()
    await fireEvent.press(
      view.getByTestId("notifications-frequency-choice-daily"),
    )
    expect(haptics.selection).toHaveBeenCalledTimes(1)
  })

  it("cancels the custom sheet without a write", async () => {
    const view = await render(<NotificationDaysCustomScreen />)
    await fireEvent.changeText(
      view.getByTestId("notifications-custom-field"),
      "22",
    )
    await fireEvent.press(view.getByLabelText("Cancel"))
    expect(setNbDaysAhead).not.toHaveBeenCalled()
    expect(mockBack).toHaveBeenCalledTimes(1)
  })
})
