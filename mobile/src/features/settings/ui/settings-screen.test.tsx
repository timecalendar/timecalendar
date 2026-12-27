import { act, fireEvent, render } from "@testing-library/react-native"
import {
  createStandInClient,
  IDENTITIES,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { router } from "expo-router"

import { PaneProvider } from "@/design"
import { AccountProvider } from "@/features/account"
import { useActivityState } from "@/features/activity"
import {
  useUserCalendars,
  useUserCalendarsLoaded,
} from "@/features/calendar-sources"
import { getShowWeekends, SETTINGS_KEYS } from "@/features/settings/prefs"
import { remove } from "@/storage"
import { falseWatch, NO_APP } from "@/test-support/false-watch"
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

const mockOffered = jest.fn<boolean | null, []>()
jest.mock("@/features/account/data/use-is-account-offered", () => ({
  useIsAccountOffered: () => mockOffered(),
}))

jest.mock("@/features/watch/data/native-bridge", () => {
  const { nativeBridge } = jest.requireActual<
    typeof import("@/test-support/false-watch")
  >("@/test-support/false-watch")
  return nativeBridge
})

const mockCalendars = useUserCalendars as jest.Mock
const mockLoaded = useUserCalendarsLoaded as jest.Mock
const mockActivityState = useActivityState as jest.Mock
const mockPush = router.push as jest.Mock

beforeEach(() => {
  mockCalendars.mockReturnValue([])
  mockLoaded.mockReturnValue(true)
  mockActivityState.mockReturnValue({ unreadCount: 0 })
  mockCapability = "production"
  mockOffered.mockReturnValue(false)
  mockPush.mockReset()
  falseWatch.reset()
  falseWatch.tell(NO_APP)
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

    it.each([false, null])(
      "has no row about the account when the offer is %p",
      async (isOffered) => {
        mockOffered.mockReturnValue(isOffered)
        const view = await render(<SettingsScreen />)
        expect(view.queryByTestId("settings-account")).toBeNull()
        expect(view.queryByText(/account/i)).toBeNull()
      },
    )

    it("opens the account from the last row of Calendars, with no value signed out", async () => {
      mockOffered.mockReturnValue(true)
      const view = await render(<SettingsScreen />)
      const ids = view
        .getAllByTestId(/^settings-/)
        .map((node) => String(node.props.testID))
      expect(ids.indexOf("settings-account")).toBeGreaterThan(
        ids.indexOf("settings-show-weekends-row"),
      )
      expect(ids.indexOf("settings-account")).toBeLessThan(
        ids.indexOf("settings-activity"),
      )
      expect(view.getByText("Account and sync")).toBeOnTheScreen()
      expect(view.queryByText(/Signed in|Paused/)).toBeNull()
      await fireEvent.press(view.getByTestId("settings-account"))
      expect(mockPush).toHaveBeenCalledWith("/account")
    })

    it.each([
      ["upToDate", "Signed in"],
      ["waiting", "Signed in"],
      ["offline", "Signed in"],
      ["joining", "In progress"],
      ["paused", "Paused"],
      ["sessionEnded", "Paused"],
      ["updateRequired", "Paused"],
    ] as const)("says on the row when %s: %s", async (status, value) => {
      mockOffered.mockReturnValue(true)
      const client = createStandInClient({ state: STATES[status] })
      const view = await render(
        <AccountProvider
          value={{ client, identity: IDENTITIES.google, signIn: jest.fn() }}
        >
          <SettingsScreen />
        </AccountProvider>,
      )
      expect(view.getByText(value)).toBeOnTheScreen()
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

describe("the help about the watch", () => {
  const LINES = ["settings-watch-face", "settings-watch-closed-app"]

  it("is not there without our app on a watch, and comes with it", async () => {
    const view = await render(<SettingsScreen />)
    for (const id of LINES) expect(view.queryByTestId(id)).toBeNull()
    await act(async () => falseWatch.tell({ isAppInstalled: true }))
    for (const id of LINES) expect(view.getByTestId(id)).toBeOnTheScreen()
    // The name of the row says the text, so VoiceOver does not say it again.
    for (const words of [/^Touch and hold/, /^If you swipe/])
      expect(
        view.getByText(words, { includeHiddenElements: true }),
      ).toBeTruthy()
    // A session that is not ready says nothing about the app.
    await act(async () => falseWatch.tell({ isSettled: false, ...NO_APP }))
    expect(view.getByTestId(LINES[0]!)).toBeOnTheScreen()
    await act(async () => falseWatch.tell({ isSettled: true }))
    expect(view.queryByTestId(LINES[0]!)).toBeNull()
  })

  describe("on Android", () => {
    usePlatform("android")
    it("never comes", async () => {
      falseWatch.tell({ isAppInstalled: true })
      const view = await render(<SettingsScreen />)
      expect(view.queryByTestId(LINES[0]!)).toBeNull()
      expect(falseWatch.questions).toBe(0)
    })
  })
})
