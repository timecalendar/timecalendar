import { act, fireEvent, render } from "@testing-library/react-native"
import { createElement } from "react"

import { buildGalleryEntries } from "@/design/gallery/stories"
import { GalleryStoryContent } from "@/design/gallery/story-content"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"

import * as stories from "./exams-without-class.gallery"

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

afterAll(() => act(() => i18n.changeLanguage("en")))

const [usual, longStrings] = buildGalleryEntries([stories])

// The words of screens.md.
const TEXTS = {
  fr: [
    "Examens sans cours",
    "Physique TD",
    "Était prévu : Jeu 17 déc. à 08:30",
    "Le cours n’est plus dans votre calendrier. L’examen a peut-être été déplacé ou annulé : vérifiez auprès de votre établissement.",
    "Retirer",
  ],
  en: [
    "Exams without a class",
    "Physique TD",
    "Was planned: Thu 17 Dec at 08:30",
    "The class is no longer in your calendar. The exam may have been moved or cancelled: check with your school.",
    "Remove",
  ],
}

describe.each(["fr", "en"] as const)("in %s", (language) => {
  beforeEach(() => act(() => i18n.changeLanguage(language)))

  describe.each(["ios", "android"] as const)("on %s", (os) => {
    usePlatform(os)

    it.each([
      ["light", 1],
      ["light", 3.1],
      ["dark", 1],
      ["dark", 3.1],
    ] as const)(
      "shows every text in %s with text x%s",
      async (scheme, scale) => {
        mockScheme = scheme
        mockFontScale = scale
        const view = await render(
          createElement(GalleryStoryContent, { entry: usual! }),
        )
        for (const text of TEXTS[language])
          expect(view.getByText(text)).toBeOnTheScreen()
      },
    )
  })
})

it("says the day alone for a whole day, and the year when it is another one", async () => {
  await act(() => i18n.changeLanguage("fr"))
  const view = await render(
    createElement(GalleryStoryContent, { entry: longStrings! }),
  )
  expect(view.getByText("Était prévu : Ven 18 déc.")).toBeOnTheScreen()
  expect(
    view.getByText("Était prévu : Mer 6 janv. 2027 à 09:00"),
  ).toBeOnTheScreen()
  await fireEvent.press(
    view.getByRole("button", { name: "Retirer Partiels des examens" }),
  )
  expect(view.queryByText("Partiels")).toBeNull()
})
