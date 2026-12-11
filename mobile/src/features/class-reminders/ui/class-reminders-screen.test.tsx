import { fireEvent, render } from "@testing-library/react-native"
import { Linking } from "react-native"

import { haptics } from "@/design"
import {
  CLASS_REMINDER_DEFAULTS,
  getClassReminderPrefs,
  updateClassReminderPrefs,
} from "@/features/class-reminders/data"
import {
  promptNotificationPermission,
  useNotificationPermissionStatus,
} from "@/features/notifications/data"
import { usePlatform } from "@/test-support/platform"

import { ClassRemindersScreen } from "./class-reminders-screen"

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  Stack: { Screen: () => null },
}))
jest.mock("@/features/notifications/data", () => ({
  promptNotificationPermission: jest.fn(),
  useNotificationPermissionStatus: jest.fn(),
}))

const mockPrompt = jest.mocked(promptNotificationPermission)
const mockPermission = jest.mocked(useNotificationPermissionStatus)

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(haptics, "selection").mockImplementation(() => undefined)
  updateClassReminderPrefs(CLASS_REMINDER_DEFAULTS)
  mockPermission.mockReturnValue("not_determined")
  mockPrompt.mockResolvedValue("authorized")
})

describe.each(["ios", "android"] as const)(
  "ClassRemindersScreen on %s",
  (os) => {
    usePlatform(os)

    it("is off by default and shows only the master switch", async () => {
      const view = await render(<ClassRemindersScreen />)
      expect(view.getByTestId("class-reminders-master-switch")).toBeTruthy()
      expect(
        view.queryByTestId("class-reminders-first-class-switch"),
      ).toBeNull()
      expect(view.queryByTestId("class-reminders-briefing-switch")).toBeNull()
    })

    it("asks the OS only when the master switch is turned on", async () => {
      const view = await render(<ClassRemindersScreen />)
      expect(mockPrompt).not.toHaveBeenCalled()
      await fireEvent(
        view.getByTestId("class-reminders-master-switch"),
        "valueChange",
        true,
      )
      expect(mockPrompt).toHaveBeenCalledTimes(1)
      expect(getClassReminderPrefs().enabled).toBe(true)
      expect(
        view.getByTestId("class-reminders-first-class-switch"),
      ).toBeTruthy()
      expect(
        view.getByTestId("class-reminders-every-class-switch"),
      ).toBeTruthy()
      expect(view.getByTestId("class-reminders-briefing-switch")).toBeTruthy()
    })

    it("writes each trigger switch and keeps every-class off by default", async () => {
      updateClassReminderPrefs({ enabled: true })
      mockPermission.mockReturnValue("authorized")
      const view = await render(<ClassRemindersScreen />)
      await fireEvent(
        view.getByTestId("class-reminders-every-class-switch"),
        "valueChange",
        true,
      )
      await fireEvent(
        view.getByTestId("class-reminders-silent-switch"),
        "valueChange",
        false,
      )
      expect(getClassReminderPrefs()).toMatchObject({
        everyClassEnabled: true,
        silentWhenNoClasses: false,
      })
      expect(mockPrompt).not.toHaveBeenCalled()
    })

    it("links to the system settings when notifications are refused", async () => {
      updateClassReminderPrefs({ enabled: true })
      mockPermission.mockReturnValue("denied")
      const openSettings = jest
        .spyOn(Linking, "openSettings")
        .mockResolvedValue(undefined)
      const view = await render(<ClassRemindersScreen />)
      await fireEvent.press(view.getByTestId("class-reminders-open-settings"))
      expect(openSettings).toHaveBeenCalled()
    })
  },
)

describe("ClassRemindersScreen lead time on Android", () => {
  usePlatform("android")

  it("picks the lead time in the radio dialog", async () => {
    updateClassReminderPrefs({ enabled: true })
    mockPermission.mockReturnValue("authorized")
    const view = await render(<ClassRemindersScreen />)
    await fireEvent.press(view.getByTestId("class-reminders-lead-row"))
    await fireEvent.press(view.getByTestId("class-reminders-lead-dialog-60"))
    expect(getClassReminderPrefs().firstClassLeadMinutes).toBe(60)
  })
})
