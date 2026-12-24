import { act, fireEvent, render, within } from "@testing-library/react-native"
import { createElement } from "react"
import type { TestInstance } from "test-renderer"

import { buildGalleryEntries } from "@/design/gallery/stories"
import { GalleryStoryContent } from "@/design/gallery/story-content"
import i18n from "@/i18n"
import { SCREEN_TEXTS } from "@/test-support/joining-texts"
import { usePlatform } from "@/test-support/platform"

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

/** What the student reads, a line for each text. */
function read(node: TestInstance): string[] {
  const textOf = (one: TestInstance): string =>
    one.children
      .map((child) => (typeof child === "string" ? child : textOf(child)))
      .join("")
  const isText = (one: TestInstance) => one.type === "Text"
  return node
    .queryAll(isText)
    .filter((one) => {
      let { parent } = one
      while (parent && !isText(parent)) parent = parent.parent
      return parent === null
    })
    .map(textOf)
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
