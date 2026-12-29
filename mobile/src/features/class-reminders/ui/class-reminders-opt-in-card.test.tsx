import { act, fireEvent, render } from "@testing-library/react-native"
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
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"

import { ClassRemindersOptInCard } from "./class-reminders-opt-in-card"

jest.mock("@/hooks/use-uses-24-hour-clock", () => ({
  useUses24HourClock: jest.fn(() => true),
}))
jest.mock("@/features/notifications/data", () => ({
  promptNotificationPermission: jest.fn(),
  useNotificationPermissionStatus: jest.fn(),
}))

const mockPrompt = jest.mocked(promptNotificationPermission)
const mockPermission = jest.mocked(useNotificationPermissionStatus)

beforeEach(() => {
  jest.clearAllMocks()
  jest.spyOn(haptics, "success").mockImplementation(() => undefined)
  jest.spyOn(haptics, "warning").mockImplementation(() => undefined)
  jest.spyOn(haptics, "selection").mockImplementation(() => undefined)
  updateClassReminderPrefs(CLASS_REMINDER_DEFAULTS)
  mockPermission.mockReturnValue("not_determined")
  mockPrompt.mockResolvedValue("authorized")
  jest.mocked(useUses24HourClock).mockReturnValue(true)
})

describe("ClassRemindersOptInCard", () => {
  it("names itself Notifications at first glance", async () => {
    const { getByTestId, getByText } = await render(<ClassRemindersOptInCard />)
    const header = getByTestId("class-reminders-opt-in-header")
    expect(header.props.accessibilityRole).toBe("header")
    expect(header.props.accessibilityLabel).toBe(
      "Notifications. Get alerts before your classes",
    )
    expect(
      getByTestId("class-reminders-opt-in-bell", {
        includeHiddenElements: true,
      }),
    ).toBeTruthy()
    expect(getByText("Notifications")).toBeTruthy()
    expect(getByText("Enable notifications")).toBeTruthy()
    expect(getByText("Not now")).toBeTruthy()
  })

  it("offers two pre-selected reminders without turning anything on", async () => {
    const { getByTestId } = await render(<ClassRemindersOptInCard />)
    for (const id of ["first-class", "briefing"]) {
      expect(
        getByTestId(`class-reminders-opt-in-${id}`).props.accessibilityState,
      ).toMatchObject({ selected: true })
    }
    expect(getClassReminderPrefs().enabled).toBe(false)
    expect(mockPrompt).not.toHaveBeenCalled()
  })

  it("turns on the chosen reminders once the OS allows notifications", async () => {
    const { getByTestId, queryByTestId } = await render(
      <ClassRemindersOptInCard />,
    )
    await fireEvent.press(getByTestId("class-reminders-opt-in-briefing"))
    await fireEvent.press(getByTestId("class-reminders-opt-in-enable"))
    await act(async () => {})
    expect(mockPrompt).toHaveBeenCalledTimes(1)
    expect(getClassReminderPrefs()).toMatchObject({
      enabled: true,
      firstClassEnabled: true,
      firstClassLeadMinutes: 30,
      eveningBriefingEnabled: false,
      onboardingPromptDismissed: true,
      // Only what the card showed: the other triggers are written off.
      postGapEnabled: false,
      examsAndChecklistsEnabled: false,
      everyClassEnabled: false,
    })
    expect(haptics.success).toHaveBeenCalled()
    expect(queryByTestId("class-reminders-opt-in")).toBeNull()
  })

  it("does not prompt again when notifications are already allowed", async () => {
    mockPermission.mockReturnValue("authorized")
    const { getByTestId } = await render(<ClassRemindersOptInCard />)
    await fireEvent.press(getByTestId("class-reminders-opt-in-enable"))
    await act(async () => {})
    expect(mockPrompt).not.toHaveBeenCalled()
    expect(getClassReminderPrefs().enabled).toBe(true)
  })

  it("stays off, explains and offers the settings when the OS refuses", async () => {
    mockPrompt.mockResolvedValue("denied")
    const openSettings = jest
      .spyOn(Linking, "openSettings")
      .mockResolvedValue(undefined)
    const { getByTestId, getByText, queryByTestId } = await render(
      <ClassRemindersOptInCard />,
    )
    await fireEvent.press(getByTestId("class-reminders-opt-in-enable"))
    await act(async () => {})
    expect(getClassReminderPrefs().enabled).toBe(false)
    expect(getByText(/Notifications are blocked for TimeCalendar/)).toBeTruthy()
    expect(queryByTestId("class-reminders-opt-in-enable")).toBeNull()
    await fireEvent.press(getByTestId("class-reminders-opt-in-open-settings"))
    expect(openSettings).toHaveBeenCalled()
  })

  it("offers settings or a deliberate retry after a possible swipe-away", async () => {
    mockPermission.mockReturnValue("blocked_or_dismissed")
    const view = await render(<ClassRemindersOptInCard />)
    expect(
      view.getByTestId("class-reminders-opt-in-open-settings"),
    ).toBeTruthy()
    expect(view.getByTestId("class-reminders-opt-in-enable")).toBeTruthy()
    expect(mockPrompt).not.toHaveBeenCalled()
    expect(getClassReminderPrefs().enabled).toBe(false)
  })

  it("offers the settings straight away when notifications are already refused", async () => {
    mockPermission.mockReturnValue("denied")
    const { getByTestId, queryByTestId } = await render(
      <ClassRemindersOptInCard />,
    )
    expect(getByTestId("class-reminders-opt-in-open-settings")).toBeTruthy()
    expect(queryByTestId("class-reminders-opt-in-enable")).toBeNull()
    expect(mockPrompt).not.toHaveBeenCalled()
  })

  it("prints the briefing time in the device's 12-hour convention", async () => {
    jest.mocked(useUses24HourClock).mockReturnValue(false)
    const { getByText } = await render(<ClassRemindersOptInCard />)
    expect(getByText("Evening briefing at 8:30 PM")).toBeTruthy()
    expect(getByText("30 min before your first class")).toBeTruthy()
  })

  it("'Not now' retires the card and keeps reminders off", async () => {
    const { getByTestId, queryByTestId } = await render(
      <ClassRemindersOptInCard />,
    )
    await fireEvent.press(getByTestId("class-reminders-opt-in-later"))
    expect(mockPrompt).not.toHaveBeenCalled()
    expect(getClassReminderPrefs()).toMatchObject({
      enabled: false,
      onboardingPromptDismissed: true,
    })
    expect(queryByTestId("class-reminders-opt-in")).toBeNull()
  })

  it("renders nothing once reminders are on", async () => {
    updateClassReminderPrefs({ enabled: true })
    const { queryByTestId } = await render(<ClassRemindersOptInCard />)
    expect(queryByTestId("class-reminders-opt-in")).toBeNull()
  })
})
