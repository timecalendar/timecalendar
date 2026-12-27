import { fireEvent, render, within } from "@testing-library/react-native"
import * as Linking from "expo-linking"
import { router } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import { AccessibilityInfo } from "react-native"

import type { UpdateInfo } from "@/features/about/data"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"

import { AboutScreen } from "./about-screen"

const mockAnnounce = jest.spyOn(AccessibilityInfo, "announceForAccessibility")
const mockReadUpdateInfo = jest.fn<UpdateInfo, []>()

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: { Screen: () => null },
}))
jest.mock("expo-linking", () => ({ openURL: jest.fn() }))
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }))
jest.mock("@/features/about/data", () => ({
  ...jest.requireActual<object>("@/features/about/data/privacy-url"),
  readApplicationInfo: () => ({
    kind: "versionAndBuild",
    version: "4.0.0",
    build: "135",
  }),
  readUpdateInfo: () => mockReadUpdateInfo(),
}))

beforeEach(async () => {
  await i18n.changeLanguage("en")
  jest.mocked(router.push).mockReset()
  jest.mocked(Linking.openURL).mockReset()
  jest.mocked(WebBrowser.openBrowserAsync).mockReset()
  mockAnnounce.mockClear()
  mockReadUpdateInfo.mockReturnValue({
    update: { kind: "embedded" },
    channel: { kind: "named", name: "preview" },
    runtimeVersion: { kind: "known", value: "1ec41fdc" },
  })
})

describe.each(["ios", "android"] as const)("AboutScreen on %s", (platform) => {
  usePlatform(platform)

  it("renders the brand header and action and navigation rows in one native host", async () => {
    const view = await render(<AboutScreen />)
    expect(
      view.getAllByTestId(
        platform === "ios"
          ? "swiftui-form-scroll-owner"
          : "compose-lazy-column-scroll-owner",
      ),
    ).toHaveLength(1)
    expect(view.getByRole("header", { name: "TimeCalendar" })).toBeOnTheScreen()
    expect(view.getByTestId("about-version")).toHaveTextContent(
      "Version 4.0.0 (135)",
    )
    expect(
      view.getByText("Your university timetable, on your phone."),
    ).toBeOnTheScreen()
    await fireEvent.press(view.getByTestId("about-changelog"))
    expect(router.push).toHaveBeenCalledWith("/changelog")
    await fireEvent.press(view.getByTestId("about-privacy"))
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://timecalendar.app/privacy-policy/en",
    )
  })

  it("opens the French privacy policy when the app language is French", async () => {
    await i18n.changeLanguage("fr")
    const view = await render(<AboutScreen />)
    await fireEvent.press(view.getByTestId("about-privacy"))
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://timecalendar.app/privacy-policy",
    )
  })

  it("gives the contact row its address and, on iOS, every row its hint", async () => {
    const view = await render(<AboutScreen />)
    expect(
      within(view.getByTestId("about-contact")).getByText(
        "hello@timecalendar.app",
      ),
    ).toBeOnTheScreen()
    if (platform !== "ios") return
    expect(view.getByTestId("about-contact").props.accessibilityValue).toEqual({
      text: "hello@timecalendar.app",
    })
    expect(
      Object.fromEntries(
        ["about-privacy", "about-contact", "about-changelog"].map((id) => [
          id,
          view.getByTestId(id).props.accessibilityHint,
        ]),
      ),
    ).toEqual({
      "about-privacy": "Opens the privacy policy in the in-app browser",
      "about-contact": "Opens your email app to contact TimeCalendar",
      "about-changelog": "Opens the full release history",
    })
    const developerRows = view.getAllByTestId(/^about-developer-/)
    expect(developerRows).toHaveLength(2)
    for (const row of developerRows) {
      expect(row.props.accessibilityHint).toMatch(
        /^Opens .+’s website in the in-app browser$/,
      )
    }
  })

  const expectValueRow = (
    view: Awaited<ReturnType<typeof render>>,
    testID: string,
    expected: string,
  ) => {
    const node = view.getByTestId(testID)
    if (platform === "ios") {
      expect(node.props.accessibilityValue).toEqual({ text: expected })
      expect(
        view.getByText(expected, { includeHiddenElements: true }),
      ).toBeTruthy()
    } else {
      expect(within(node).getByText(expected)).toBeOnTheScreen()
    }
  }

  it("shows embedded update diagnostics without a published row", async () => {
    const view = await render(<AboutScreen />)
    expectValueRow(view, "about-update", "Embedded")
    expect(view.queryByTestId("about-update-published")).toBeNull()
    expectValueRow(view, "about-channel", "preview")
    expectValueRow(view, "about-runtime-version", "1ec41fdc")
  })

  it("shows the OTA update id and published timestamp when running an OTA", async () => {
    mockReadUpdateInfo.mockReturnValue({
      update: {
        kind: "ota",
        id: "8f3c2a1b-1111-2222-3333-444455556666",
        createdAt: new Date("2026-12-11T08:01:00.000Z"),
      },
      channel: { kind: "named", name: "preview" },
      runtimeVersion: { kind: "known", value: "1ec41fdc" },
    })
    const view = await render(<AboutScreen />)
    expectValueRow(view, "about-update", "8f3c2a1b-1111-2222-3333-444455556666")
    expect(view.getByTestId("about-update-published")).toBeOnTheScreen()
  })

  it("writes the first of a month with its rank in French", async () => {
    await i18n.changeLanguage("fr")
    mockReadUpdateInfo.mockReturnValue({
      update: {
        kind: "ota",
        id: "8f3c2a1b-1111-2222-3333-444455556666",
        // This page tells the hour of the phone itself.
        createdAt: new Date(2026, 9, 1, 12),
      },
      channel: { kind: "named", name: "preview" },
      runtimeVersion: { kind: "known", value: "1ec41fdc" },
    })
    const view = await render(<AboutScreen />)
    expect(
      view.getByText(/^1er oct\. 2026/u, { includeHiddenElements: true }),
    ).toBeTruthy()
  })

  it("shows updates off and em-dash fallbacks when updates are disabled", async () => {
    mockReadUpdateInfo.mockReturnValue({
      update: { kind: "embedded" },
      channel: { kind: "off" },
      runtimeVersion: { kind: "unknown" },
    })
    const view = await render(<AboutScreen />)
    expectValueRow(view, "about-update", "Embedded")
    expectValueRow(view, "about-channel", "Updates off")
    expectValueRow(view, "about-runtime-version", "Unavailable")
  })
})

describe("AboutScreen grouping on iOS", () => {
  usePlatform("ios")

  it("groups rows into three sections and cues every external link", async () => {
    const view = await render(<AboutScreen />)
    expect(view.getByText("App information")).toBeOnTheScreen()
    expect(view.getByText("Developers")).toBeOnTheScreen()
    expect(view.getByText("Version")).toBeOnTheScreen()
    expect(view.queryByText("Privacy")).toBeNull()
    expect(view.queryByText("Contact")).toBeNull()
    // Privacy, contact and the two developer sites leave the app.
    expect(view.getAllByTestId("swiftui-image-arrow.up.forward")).toHaveLength(
      4,
    )
  })
})

it("keeps localized failure feedback when an action rejects", async () => {
  jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error("offline"))
  const queued = jest
    .spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions")
    .mockImplementation(() => undefined)
  const view = await render(<AboutScreen />)
  await fireEvent.press(view.getByTestId("about-contact"))
  expect(await view.findByTestId("about-link-error")).toBeOnTheScreen()
  expect(queued).toHaveBeenCalledWith(
    expect.stringContaining("We couldn’t open this link. Please try again."),
    { queue: true },
  )
  expect(mockAnnounce).not.toHaveBeenCalled()
  queued.mockRestore()
})

it.each([
  ["fr", "https://timecalendar.app/privacy-policy"],
  ["fr-FR", "https://timecalendar.app/privacy-policy"],
  ["en", "https://timecalendar.app/privacy-policy/en"],
  ["en-US", "https://timecalendar.app/privacy-policy/en"],
  ["de", "https://timecalendar.app/privacy-policy/en"],
] as const)(
  "routes %s to %s when opening the privacy policy",
  async (locale, expectedUrl) => {
    await i18n.changeLanguage(locale)
    const view = await render(<AboutScreen />)
    await fireEvent.press(view.getByTestId("about-privacy"))
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(expectedUrl)
  },
)
