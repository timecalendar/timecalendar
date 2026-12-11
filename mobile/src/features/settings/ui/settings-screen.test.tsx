import { fireEvent, render } from "@testing-library/react-native"
import { router } from "expo-router"

import { PaneProvider } from "@/design"
import { useActivityState } from "@/features/activity"
import {
  useUserCalendars,
  useUserCalendarsLoaded,
} from "@/features/calendar-sources"
import { getShowWeekends, SETTINGS_KEYS } from "@/features/settings/prefs"
import { remove } from "@/storage"
import { usePlatform } from "@/test-support/platform"
import { IconTileTones } from "@/theme"

import { SettingsScreen, SettingsView } from "./settings-screen"

jest.mock("@/features/calendar-sources", () => ({
  useUserCalendars: jest.fn(),
  useUserCalendarsLoaded: jest.fn(),
}))
jest.mock("@/features/activity", () => ({
  formatUnreadBadge: jest.requireActual("@/features/activity/data/unread-badge")
    .formatUnreadBadge,
  useActivityState: jest.fn(),
}))
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))

let mockCapability: "development" | "preview" | "production" = "production"
jest.mock("@/features/environment", () => ({
  getBackendEnvironmentCapability: () => mockCapability,
}))

const mockCalendars = useUserCalendars as jest.Mock
const mockLoaded = useUserCalendarsLoaded as jest.Mock
const mockActivityState = useActivityState as jest.Mock
const mockPush = router.push as jest.Mock

beforeEach(() => {
  mockCalendars.mockReturnValue([])
  mockLoaded.mockReturnValue(true)
  mockActivityState.mockReturnValue({ unreadCount: 0 })
  mockCapability = "production"
  mockPush.mockReset()
  remove(SETTINGS_KEYS.showWeekends)
})

describe.each(["ios", "android"] as const)(
  "SettingsScreen on %s",
  (platform) => {
    usePlatform(platform)

    it("renders the grouped hub destinations", async () => {
      const view = await render(<SettingsScreen />)
      for (const id of [
        "settings-activity",
        "settings-personal-events",
        "settings-subjects",
        "settings-hidden-events",
        "settings-appearance",
        "settings-timezone",
        "settings-notifications",
        "settings-about",
        "settings-feedback",
      ]) {
        expect(view.getByTestId(id)).toBeOnTheScreen()
      }
    })

    it("groups About with Feedback and tones iOS tiles semantically", async () => {
      const view = await render(<SettingsScreen />)
      expect(view.getByTestId("settings-about")).toBeOnTheScreen()
      if (platform === "android") {
        expect(
          view
            .getAllByTestId(/^settings-section-/)
            .map((node) => node.props.testID),
        ).toEqual([
          "settings-section-events",
          "settings-section-preferences",
          "settings-section-appSupport",
        ])
        return
      }
      const toneOf = (symbol: string) =>
        JSON.stringify(
          (
            view.getByTestId(`swiftui-image-${symbol}`).props.modifiers as {
              $type: string
            }[]
          ).find((modifier) => modifier.$type === "background"),
        )
      expect(toneOf("calendar")).toContain(IconTileTones.light.brand)
      expect(toneOf("bubble.left.and.text.bubble.right")).toContain(
        IconTileTones.light.green,
      )
    })

    it("routes whole rows and toggles weekends once", async () => {
      const view = await render(<SettingsScreen />)
      await fireEvent.press(view.getByTestId("settings-appearance"))
      expect(mockPush).toHaveBeenCalledWith("/appearance-settings")
      await fireEvent.press(
        view.getByTestId(
          platform === "ios"
            ? "settings-show-weekends-switch"
            : "settings-show-weekends-row",
        ),
      )
      expect(getShowWeekends()).toBe(false)
    })
  },
)

it("preserves loading, empty, populated, badge, and developer states", async () => {
  mockLoaded.mockReturnValue(false)
  const view = await render(<SettingsScreen />)
  expect(
    view.getByTestId("settings-calendar-summary-loading"),
  ).toBeOnTheScreen()

  mockLoaded.mockReturnValue(true)
  await view.rerender(<SettingsScreen />)
  expect(view.getByText("Add your first calendar")).toBeOnTheScreen()

  mockCalendars.mockReturnValue([{ visible: true }, { visible: false }])
  mockActivityState.mockReturnValue({ unreadCount: 100 })
  mockCapability = "development"
  await view.rerender(<SettingsScreen />)
  expect(view.getByText("2 calendars")).toBeOnTheScreen()
  expect(view.getByText("99+")).toBeOnTheScreen()
  expect(view.getByText("Developer")).toBeOnTheScreen()
  for (const id of [
    "settings-section-environment",
    "settings-environment",
    "settings-gallery",
  ]) {
    expect(view.queryByTestId(id)).toBeNull()
  }
  await fireEvent.press(view.getByTestId("settings-developer"))
  expect(mockPush).toHaveBeenCalledWith("/developer")
})

it("shows the developer row on preview builds", async () => {
  mockCapability = "preview"
  const view = await render(<SettingsScreen />)
  expect(view.getByText("Developer")).toBeOnTheScreen()
  expect(view.getByTestId("settings-developer")).toBeOnTheScreen()
})

it("hides the developer section in production", async () => {
  const view = await render(<SettingsScreen />)
  expect(view.queryByText("Developer")).toBeNull()
  expect(view.queryByTestId("settings-developer")).toBeNull()
})

describe("SettingsView pane presentation", () => {
  it("omits PaneHeader in default screen presentation", async () => {
    const view = await render(<SettingsView />)
    expect(view.queryByTestId("settings-pane-header")).toBeNull()
  })

  it("renders PaneHeader in pane presentation and invokes pane onClose", async () => {
    const paneOnClose = jest.fn()
    const view = await render(
      <PaneProvider presentation="pane" role="companion" onClose={paneOnClose}>
        <SettingsView />
      </PaneProvider>,
    )
    expect(view.getByTestId("settings-pane-header")).toBeOnTheScreen()
    expect(view.getByText("Settings")).toBeOnTheScreen()
    expect(view.getByTestId("settings-appearance")).toBeOnTheScreen()
    await fireEvent.press(view.getByTestId("settings-pane-header-close"))
    expect(paneOnClose).toHaveBeenCalledTimes(1)
  })

  it("prefers an explicit onClose prop over pane.onClose", async () => {
    const paneOnClose = jest.fn()
    const propOnClose = jest.fn()
    const view = await render(
      <PaneProvider presentation="pane" role="companion" onClose={paneOnClose}>
        <SettingsView onClose={propOnClose} />
      </PaneProvider>,
    )
    await fireEvent.press(view.getByTestId("settings-pane-header-close"))
    expect(propOnClose).toHaveBeenCalledTimes(1)
    expect(paneOnClose).not.toHaveBeenCalled()
  })
})
