import { fireEvent, render, within } from "@testing-library/react-native"
import * as Linking from "expo-linking"
import { router } from "expo-router"
import * as WebBrowser from "expo-web-browser"
import { AccessibilityInfo } from "react-native"

import { usePlatform } from "@/test-support/platform"

import { AboutScreen } from "./about-screen"

const mockAnnounce = jest.spyOn(AccessibilityInfo, "announceForAccessibility")

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: { Screen: () => null },
}))
jest.mock("expo-linking", () => ({ openURL: jest.fn() }))
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn() }))
jest.mock("@/features/about/data", () => ({
  readApplicationInfo: () => ({
    kind: "versionAndBuild",
    version: "4.0.0",
    build: "135",
  }),
}))

beforeEach(() => {
  jest.mocked(router.push).mockReset()
  jest.mocked(Linking.openURL).mockReset()
  jest.mocked(WebBrowser.openBrowserAsync).mockReset()
  mockAnnounce.mockClear()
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
      "Version 4.0.0 · Build 135",
    )
    expect(
      view.getByText(
        "With TimeCalendar, easily access your university schedule.",
      ),
    ).toBeOnTheScreen()
    expect(
      view.getByText(
        "This app was created to make student life simpler, with schedules always close at hand.",
      ),
    ).toBeOnTheScreen()
    await fireEvent.press(view.getByTestId("about-changelog"))
    expect(router.push).toHaveBeenCalledWith("/changelog")
    await fireEvent.press(view.getByTestId("about-privacy"))
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalled()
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
})

describe("AboutScreen grouping on iOS", () => {
  usePlatform("ios")

  it("groups rows into two sections and cues every external link", async () => {
    const view = await render(<AboutScreen />)
    expect(view.getByText("App information")).toBeOnTheScreen()
    expect(view.getByText("Developers")).toBeOnTheScreen()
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
