import { act, fireEvent, render } from "@testing-library/react-native"
import { createElement } from "react"
import type { TestInstance } from "test-renderer"

import { buildGalleryEntries } from "@/design/gallery/stories"
import { GalleryStoryContent } from "@/design/gallery/story-content"
import i18n from "@/i18n"
import { SCREEN_TEXTS } from "@/test-support/leaving-texts"
import { usePlatform } from "@/test-support/platform"

import * as stories from "./leaving.gallery"

jest.mock("@/features/account/data/leaving", () => ({
  eraseEverything: jest.fn(),
  mustEraseAtStart: () => false,
}))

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
const names = entries.map(({ id }) => id.replace("account-leaving--", ""))
const open = (story: string) => {
  const entry = entries.find(({ id }) => id === `account-leaving--${story}`)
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
      expect(read((await open(story)).container)).toEqual(
        expect.arrayContaining([...texts]),
      )
    },
  )

  describe.each(["ios", "android"] as const)("on %s", (os) => {
    usePlatform(os)

    it.each(names)(
      "keeps every text and control of %s in the dark, with the largest text",
      async (story) => {
        const usual = await open(story)
        const texts = read(usual.container)
        const buttons = usual.queryAllByRole("button").length
        await usual.unmount()
        expect(texts).not.toEqual([])

        mockScheme = "dark"
        mockFontScale = 3.1
        const view = await open(story)
        expect(read(view.container)).toEqual(texts)
        expect(view.queryAllByRole("button")).toHaveLength(buttons)
        for (const button of view.queryAllByRole("button"))
          expect(button).toHaveAccessibleName()
      },
    )
  })
})

describe("for a screen reader", () => {
  it("reads the consequence with each button, once", async () => {
    const view = await open("put-back")
    for (const name of [
      "Keep the data on this phone. Your next changes will stay here, unless you sign in again.",
      "Remove the data from this phone. It stays in your account.",
      "Put back the data from before 12 March. It will replace what this phone shows. Your account does not change.",
      "Cancel",
    ])
      expect(view.getByRole("button", { name })).toBeOnTheScreen()
    expect(view.queryByText("It stays in your account.")).toBeNull()
  })

  it.each(["sign-out", "remove-warning", "delete-account", "deleted"])(
    "has a header at the top of %s",
    async (story) => {
      expect((await open(story)).getAllByRole("header")).toHaveLength(1)
    },
  )
})

it("says for each problem that the account still exists", async () => {
  const view = await open("delete-problems")
  for (const problem of [
    "failed",
    "signInFirst",
    "appleRefused",
    "otherPerson",
  ]) {
    await fireEvent.press(
      view.getByTestId(`gallery-account-leaving-${problem}`),
    )
    expect(view.getByText(/Your account still exists/)).toBeOnTheScreen()
  }
})
