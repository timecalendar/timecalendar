import { act, fireEvent, render, within } from "@testing-library/react-native"
import { createElement } from "react"

import { buildGalleryEntries } from "@/design/gallery/stories"
import { GalleryStoryContent } from "@/design/gallery/story-content"
import i18n from "@/i18n"
import { SCREEN_TEXTS } from "@/test-support/joining-texts"
import { usePlatform } from "@/test-support/platform"
import { readTexts as read } from "@/test-support/read-texts"

import * as stories from "./joining.gallery"

let mockFontScale = 1
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 390,
    height: 844,
    scale: 3,
    fontScale: mockFontScale,
  }),
}))

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

const entries = buildGalleryEntries([stories])
const open = (story: string) => {
  const entry = entries.find(({ id }) => `account-joining--${story}` === id)
  if (!entry) throw new Error(`No story ${story}`)
  return render(createElement(GalleryStoryContent, { entry }))
}

beforeEach(() => {
  mockFontScale = 1
  mockScheme = "light"
})
afterAll(() => act(() => i18n.changeLanguage("en")))

describe.each(["fr", "en"] as const)("in %s", (language) => {
  beforeEach(() => act(() => i18n.changeLanguage(language)))

  it.each(Object.entries(SCREEN_TEXTS[language]))(
    "shows the texts of screens.md in the story %s",
    async (story, texts) => {
      expect(read((await open(story)).container)).toEqual(texts)
    },
  )

  describe.each(["ios", "android"] as const)("on %s", (os) => {
    usePlatform(os)

    it.each(
      (["light", "dark"] as const).flatMap((scheme) =>
        [1, 3.1].map((scale) => [scheme, scale] as const),
      ),
    )(
      "keeps every text and control in %s with text x%s",
      async (scheme, scale) => {
        for (const { id } of entries) {
          const story = id.replace("account-joining--", "")
          mockScheme = "light"
          mockFontScale = 1
          const usual = await open(story)
          const texts = read(usual.container)
          await usual.unmount()

          mockScheme = scheme
          mockFontScale = scale
          const view = await open(story)
          expect(read(view.container)).toEqual(texts)
          for (const button of view.queryAllByRole("button"))
            expect(button).toHaveAccessibleName()
          await view.unmount()
        }
      },
    )
  })
})

describe("for a screen reader", () => {
  it("reads the sentence about other dates once, and names what became of a date", async () => {
    const view = await open("series-differences")
    const sentence =
      "In your account, one date of this event may be extra or missing. Check your calendar."
    expect(view.getAllByText(sentence)).toHaveLength(1)
    // Cut at no size of text.
    expect(view.getByText(sentence)).not.toHaveProp("numberOfLines")
    const texts = read(view.container)
    const mark = ["On this phone: Yes", "In your account: No"]
    expect(texts.slice(1)).toEqual([
      ...["Basket", "Repeat", sentence],
      ...["Basket", "Changed date: Thu, Oct 22, 2026", ...mark],
      ...["Basket", "Deleted date: Thu, Nov 5, 2026", ...mark],
      ...["Basket", "Date: Thu, Nov 12, 2026"],
      ...["On this phone: Changed", "In your account: Deleted"],
    ])
  })

  it("reads the consequence with each button, once", async () => {
    const view = await open("question")
    for (const name of [
      "Add. Nothing is deleted.",
      "Do not add. This data is set aside on this phone for 30 days, then erased.",
      "Cancel. Nothing changes and you stay signed out.",
    ])
      expect(view.getByRole("button", { name })).toBeOnTheScreen()
    expect(view.queryByText("Nothing is deleted.")).toBeNull()
  })

  it("reads each side in one sentence", async () => {
    const view = await open("question")
    const side = within(view.getByTestId("joining-question-device"))
    expect(
      side.getByText("On this phone: L3 Info · 4 personal events, 7 tasks"),
    ).toBeOnTheScreen()
  })

  it("reads what differs after the two sides, then what [Compare] compares", async () => {
    const view = await open("not-kept")
    const line =
      "1 subject has a different name, colour or note here. Your account keeps its own."
    expect(view.getByText(line)).toBeOnTheScreen()
    const compare = view.getByRole("button", { name: `Compare. ${line}` })
    expect(compare).toBeOnTheScreen()
    // The order of the page is the one of a screen reader.
    const texts = read(view.container)
    const at = (text: string) => texts.findIndex((own) => own.includes(text))
    expect(at("In your account:")).toBe(at(line) - 1)
    expect(at("Compare")).toBe(at(line) + 1)
    expect(texts.indexOf("Add")).toBe(at(line) + 2)
    expect(
      view.getByRole("button", {
        name: "Add. The different values on this phone are erased.",
      }),
    ).toBeOnTheScreen()
  })

  it("has a header at the top of each page", async () => {
    for (const story of ["question", "end"]) {
      const view = await open(story)
      expect(view.getAllByRole("header").length).toBeGreaterThan(0)
      await view.unmount()
    }
  })
})

it("shows the line about a shared device on a tablet only", async () => {
  const line = /Do you share this device/
  expect((await open("question")).queryByText(line)).toBeNull()
  const tablet = await open("question-tablet")
  expect(tablet.getByText(line)).toBeOnTheScreen()
  expect(
    tablet.getByText("Add this tablet's data to your account?"),
  ).toBeOnTheScreen()
})

it("says for each failure what happened to the data", async () => {
  const view = await open("failures")
  for (const reason of [
    "offline",
    "unavailable",
    "newAccountsPaused",
    "noSpace",
    "otherAccount",
  ]) {
    await fireEvent.press(
      view.getByTestId(`gallery-account-joining-reason-${reason}`),
    )
    expect(
      view.getByText(/Nothing changed: your data is still/),
    ).toBeOnTheScreen()
  }
})
