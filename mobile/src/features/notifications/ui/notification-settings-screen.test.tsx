import { fireEvent, render } from "@testing-library/react-native"
import { router } from "expo-router"
import { Linking } from "react-native"

import { haptics } from "@/design"
import {
  getClassReminderPrefs,
  updateClassReminderPrefs,
} from "@/features/class-reminders/data"
import {
  promptNotificationPermission,
  useNotificationPermissionStatus,
  useNotificationPreferences,
} from "@/features/notifications/data"
import { usePlatform } from "@/test-support/platform"

import NotificationSettingsScreen from "./notification-settings-screen"

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  Stack: { Screen: () => null },
}))
jest.mock("@/features/notifications/data")
jest.mock("@/design/haptics", () => ({
  haptics: { selection: jest.fn(), success: jest.fn() },
}))

const mockPush = router.push as jest.Mock

const mockUseNotificationPreferences = useNotificationPreferences as jest.Mock
const mockPermission = jest.mocked(useNotificationPermissionStatus)
const mockPrompt = jest.mocked(promptNotificationPermission)
const setFrequency = jest.fn()
const setNbDaysAhead = jest.fn()
const setIsActive = jest.fn()
const retry = jest.fn()

function mockPrefs(overrides: Record<string, unknown> = {}) {
  mockUseNotificationPreferences.mockReturnValue({
    frequency: "immediately",
    nbDaysAhead: 7,
    isActive: true,
    setFrequency,
    setNbDaysAhead,
    setIsActive,
    status: { state: "acknowledged" },
    retry,
    ...overrides,
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  mockPrefs()
  mockPermission.mockReturnValue("authorized")
  mockPrompt.mockResolvedValue("authorized")
})

describe.each(["ios", "android"] as const)(
  "NotificationSettingsScreen permission on %s",
  (os) => {
    usePlatform(os)

    it("shows no permission section once authorized or still unknown", async () => {
      const view = await render(<NotificationSettingsScreen />)
      expect(view.queryByTestId("notifications-open-settings")).toBeNull()
      expect(view.queryByTestId("notifications-request-permission")).toBeNull()

      mockPermission.mockReturnValue("unknown")
      await view.rerender(<NotificationSettingsScreen />)
      expect(view.queryByTestId("notifications-open-settings")).toBeNull()
      expect(view.queryByTestId("notifications-request-permission")).toBeNull()
    })

    it("explains a system-level refusal and opens the system settings", async () => {
      const openSettings = jest
        .spyOn(Linking, "openSettings")
        .mockResolvedValue(undefined)
      mockPermission.mockReturnValue("denied")
      const view = await render(<NotificationSettingsScreen />)

      expect(
        view.getByText(/^Notifications are blocked for TimeCalendar/),
      ).toBeOnTheScreen()
      await fireEvent.press(view.getByTestId("notifications-open-settings"))
      expect(openSettings).toHaveBeenCalledTimes(1)
      expect(mockPrompt).not.toHaveBeenCalled()
      openSettings.mockRestore()
    })

    it("offers the OS prompt while undecided and subscribed", async () => {
      mockPermission.mockReturnValue("not_determined")
      const view = await render(<NotificationSettingsScreen />)

      await fireEvent.press(
        view.getByTestId("notifications-request-permission"),
      )
      expect(mockPrompt).toHaveBeenCalledTimes(1)

      mockPrefs({ isActive: false })
      await view.rerender(<NotificationSettingsScreen />)
      expect(view.queryByTestId("notifications-request-permission")).toBeNull()
    })

    it.each(["denied", "not_determined"] as const)(
      "keeps both choices off on %s",
      async (status) => {
        mockPermission.mockReturnValue("not_determined")
        mockPrefs({ isActive: false })
        mockPrompt.mockResolvedValue(status)
        const view = await render(<NotificationSettingsScreen />)
        expect(mockPrompt).not.toHaveBeenCalled()
        for (const id of [
          "notifications-reminders-switch",
          "notifications-is-active-switch",
        ]) {
          await fireEvent(view.getByTestId(id), "valueChange", true)
          expect(getClassReminderPrefs().enabled).toBe(false)
          expect(setIsActive).not.toHaveBeenCalled()
        }
        mockPermission.mockReturnValue("authorized")
        await view.rerender(<NotificationSettingsScreen />)
        expect(getClassReminderPrefs().enabled).toBe(false)
        expect(setIsActive).not.toHaveBeenCalled()
      },
    )

    it("offers settings after a possible block and retries only on tap", async () => {
      mockPrefs({ isActive: false })
      mockPermission.mockReturnValue("blocked_or_dismissed")
      const view = await render(<NotificationSettingsScreen />)
      expect(view.getByTestId("notifications-open-settings")).toBeTruthy()
      expect(mockPrompt).not.toHaveBeenCalled()
      await fireEvent(
        view.getByTestId("notifications-is-active-switch"),
        "valueChange",
        true,
      )
      expect(mockPrompt).toHaveBeenCalledTimes(1)
      expect(setIsActive).toHaveBeenCalledWith(true)
    })

    it("keeps local reminders independent of remote registration", async () => {
      mockPrefs({ isActive: false })
      const view = await render(<NotificationSettingsScreen />)
      await fireEvent(
        view.getByTestId("notifications-reminders-switch"),
        "valueChange",
        true,
      )
      expect(getClassReminderPrefs().enabled).toBe(true)
      expect(setIsActive).not.toHaveBeenCalled()
      expect(mockPrompt).not.toHaveBeenCalled()
      await fireEvent.press(
        view.getByTestId("notifications-class-reminders-row"),
      )
      expect(mockPush).toHaveBeenCalledWith("/class-reminders")
      await view.unmount()
      updateClassReminderPrefs({ enabled: false })
    })

    it("prompts when the subscription is turned on while undecided", async () => {
      mockPermission.mockReturnValue("not_determined")
      mockPrefs({ isActive: false })
      const view = await render(<NotificationSettingsScreen />)

      await fireEvent(
        view.getByTestId("notifications-is-active-switch"),
        "valueChange",
        true,
      )
      expect(setIsActive).toHaveBeenCalledWith(true)
      expect(mockPrompt).toHaveBeenCalledTimes(1)
    })

    it.each([
      ["denied", true],
      ["authorized", true],
      ["not_determined", false],
    ] as const)(
      "does not prompt (permission %s, turning on %s)",
      async (state, next) => {
        mockPermission.mockReturnValue(state)
        mockPrefs({ isActive: !next })
        const view = await render(<NotificationSettingsScreen />)
        await fireEvent(
          view.getByTestId("notifications-is-active-switch"),
          "valueChange",
          next,
        )
        if (state === "denied") expect(setIsActive).not.toHaveBeenCalled()
        else expect(setIsActive).toHaveBeenCalledWith(next)
        expect(mockPrompt).not.toHaveBeenCalled()
      },
    )
  },
)

describe("NotificationSettingsScreen on iOS", () => {
  usePlatform("ios")

  it("uses one native form and pushes choice routes without writing", async () => {
    const view = await render(<NotificationSettingsScreen />)
    expect(view.getAllByTestId("swiftui-form-scroll-owner")).toHaveLength(1)

    await fireEvent.press(view.getByTestId("notifications-frequency-row"))
    expect(mockPush).toHaveBeenCalledWith("/notification-frequency")
    await fireEvent.press(view.getByTestId("notifications-days-row"))
    expect(mockPush).toHaveBeenCalledWith("/notification-days-ahead")
    expect(setFrequency).not.toHaveBeenCalled()
    expect(setNbDaysAhead).not.toHaveBeenCalled()
  })

  it("footers each setting with its help and shows sync failure first", async () => {
    const view = await render(<NotificationSettingsScreen />)
    for (const help of [
      /^TimeCalendar receives a code.*calendar IDs.*alert settings/,
      /^Immediately: within a few minutes.*Choose how far ahead/,
    ]) {
      expect(view.getByText(help)).toBeOnTheScreen()
    }
    expect(view.queryByTestId("notifications-sync-message")).toBeNull()

    mockPrefs({ status: { state: "error" } })
    await view.rerender(<NotificationSettingsScreen />)
    const ids = view
      .getAllByTestId(/^notifications-(sync-message|is-active-switch)$/)
      .map((node) => node.props.testID as string)
    expect(ids).toEqual([
      "notifications-sync-message",
      "notifications-is-active-switch",
    ])
  })

  it.each([
    [1, "1 day"],
    [2, "2 days"],
    [12, "12 days"],
    [30, "30 days"],
  ])("shows the effective %i-day summary", async (days, label) => {
    mockPrefs({ nbDaysAhead: days })
    const view = await render(<NotificationSettingsScreen />)
    expect(view.getByText(label)).toBeTruthy()
  })

  it("merges Frequency and Days ahead into one Delivery section", async () => {
    const view = await render(<NotificationSettingsScreen />)
    expect(view.getAllByText("Calendar changes")).toHaveLength(1)
    expect(view.getByTestId("notifications-frequency-row")).toBeTruthy()
    expect(view.getByTestId("notifications-days-row")).toBeTruthy()
  })

  it("collapses Delivery while subscription intent is off, without a write", async () => {
    mockPrefs({ isActive: false, frequency: "daily", nbDaysAhead: 29 })
    const view = await render(<NotificationSettingsScreen />)
    expect(view.queryByTestId("notifications-frequency-row")).toBeNull()
    expect(view.queryByTestId("notifications-days-row")).toBeNull()
    expect(view.queryByText("Calendar changes")).toBeNull()
    expect(
      view.getByTestId("notifications-is-active-switch").props
        .accessibilityState.checked,
    ).toBe(false)
    expect(setFrequency).not.toHaveBeenCalled()
    expect(setNbDaysAhead).not.toHaveBeenCalled()
  })

  it("ticks a selection haptic on the subscription switch", async () => {
    const view = await render(<NotificationSettingsScreen />)
    await fireEvent.press(view.getByTestId("notifications-is-active-switch"))
    expect(haptics.selection).toHaveBeenCalledTimes(1)
    expect(setIsActive).toHaveBeenCalledWith(false)
  })

  it("says it is saving while the sync is pending", async () => {
    mockPrefs({ status: { state: "pending" } })
    const view = await render(<NotificationSettingsScreen />)
    expect(
      view.getByText(/Saving your notification preferences/),
    ).toBeOnTheScreen()
    expect(view.queryByText(/^This controls your subscription/)).toBeNull()
  })
})

describe("NotificationSettingsScreen on Android", () => {
  usePlatform("android")

  it("commits one frequency choice and dismisses the dialog", async () => {
    const view = await render(<NotificationSettingsScreen />)
    await fireEvent.press(view.getByTestId("notifications-frequency-row"))
    await fireEvent.press(
      view.getByTestId("notifications-frequency-dialog-daily"),
    )
    expect(setFrequency).toHaveBeenCalledTimes(1)
    expect(setFrequency).toHaveBeenCalledWith("daily")
    expect(view.queryByTestId("notifications-frequency-dialog")).toBeNull()
  })

  it("cancels a frequency choice without a write", async () => {
    const view = await render(<NotificationSettingsScreen />)
    await fireEvent.press(view.getByTestId("notifications-frequency-row"))
    await fireEvent.press(
      view.getByTestId("notifications-frequency-dialog-cancel"),
    )
    expect(setFrequency).not.toHaveBeenCalled()
  })

  it("commits one preset immediately", async () => {
    const view = await render(<NotificationSettingsScreen />)
    await fireEvent.press(view.getByTestId("notifications-days-row"))
    await fireEvent.press(view.getByTestId("notifications-days-dialog-14"))
    expect(setNbDaysAhead).toHaveBeenCalledTimes(1)
    expect(setNbDaysAhead).toHaveBeenCalledWith(14)
  })

  it("opens Custom write-free and validates before one save", async () => {
    mockPrefs({ nbDaysAhead: 12 })
    const view = await render(<NotificationSettingsScreen />)
    await fireEvent.press(view.getByTestId("notifications-days-row"))
    await fireEvent.press(view.getByTestId("notifications-days-dialog-custom"))
    expect(setNbDaysAhead).not.toHaveBeenCalled()

    await fireEvent.changeText(
      view.getByTestId("notifications-custom-field"),
      "1.5",
    )
    await fireEvent.press(view.getByTestId("notifications-custom-save"))
    expect(setNbDaysAhead).not.toHaveBeenCalled()
    expect(
      view.getByText("Enter a whole number using digits only."),
    ).toBeTruthy()

    await fireEvent.changeText(
      view.getByTestId("notifications-custom-field"),
      " 30 ",
    )
    await fireEvent.press(view.getByTestId("notifications-custom-save"))
    expect(setNbDaysAhead).toHaveBeenCalledTimes(1)
    expect(setNbDaysAhead).toHaveBeenCalledWith(30)
  })

  it("discards a Custom draft on Cancel", async () => {
    const view = await render(<NotificationSettingsScreen />)
    await fireEvent.press(view.getByTestId("notifications-days-row"))
    await fireEvent.press(view.getByTestId("notifications-days-dialog-custom"))
    await fireEvent.changeText(
      view.getByTestId("notifications-custom-field"),
      "22",
    )
    await fireEvent.press(view.getByTestId("notifications-custom-cancel"))
    expect(setNbDaysAhead).not.toHaveBeenCalled()
  })

  it("keeps shared error and Retry on the parent", async () => {
    mockPrefs({ status: { state: "error" } })
    const view = await render(<NotificationSettingsScreen />)
    await fireEvent.press(view.getByTestId("notifications-retry"))
    expect(retry).toHaveBeenCalledTimes(1)
  })
})
