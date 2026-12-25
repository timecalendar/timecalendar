import { act, fireEvent, render } from "@testing-library/react-native"
import { createElement } from "react"

import { buildGalleryEntries } from "@/design/gallery/stories"
import { GalleryStoryContent } from "@/design/gallery/story-content"
import i18n from "@/i18n"
import { usePlatform } from "@/test-support/platform"
import { readTexts } from "@/test-support/read-texts"
import { SCREEN_TEXTS } from "@/test-support/trouble-texts"

import * as stories from "./trouble.gallery"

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

jest.mock("expo-router", () => ({
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  router: { push: jest.fn() },
}))

const entries = buildGalleryEntries([stories])

async function open(story: string, scene?: string) {
  const entry = entries.find(({ id }) => id === `account-trouble--${story}`)
  if (!entry) throw new Error(`No story ${story}`)
  const view = await render(createElement(GalleryStoryContent, { entry }))
  if (scene)
    await fireEvent.press(view.getByTestId(`gallery-account-trouble-${scene}`))
  // The lists are read from the storage.
  await act(async () => undefined)
  return view
}

const STOPPED = [
  "sessionEnded",
  "updateRequired",
  "notStarted",
  "offline",
  "paused",
  "itemsRefused",
]
// Objects: a row of one value would receive the `done` of Jest as its scene.
const SCENES: readonly { story: string; scene?: string }[] = [
  ...STOPPED.map((scene) => ({ story: "stopped", scene })),
  ...STOPPED.map((scene) => ({ story: "stopped-tablet", scene })),
  ...[
    "google",
    "apple",
    "appleHidden",
    "email",
    "offline",
    "wrongClock",
    "unavailable",
    "failed",
  ].map((scene) => ({ story: "session", scene })),
  { story: "refused-items" },
  { story: "offers" },
  ...[
    "both",
    "sessionEnded",
    "updateRequired",
    "accountDeleted",
    "deletedHere",
    "deletedElsewhere",
    "signedOutOffer",
    "accountDeletedOffer",
  ].map((scene) => ({ story: "home", scene })),
  { story: "item" },
]

type Case = { story: string; scene?: string; texts: readonly string[] }

const toCases = (language: "fr" | "en"): Case[] =>
  Object.entries(SCREEN_TEXTS[language]).flatMap(([story, texts]): Case[] =>
    Array.isArray(texts)
      ? [{ story, texts: texts as readonly string[] }]
      : Object.entries(texts as Record<string, readonly string[]>).map(
          ([scene, own]) => ({ story, scene, texts: own }),
        ),
  )

beforeEach(() => {
  mockFontScale = 1
  mockScheme = "light"
})
afterAll(() => act(() => i18n.changeLanguage("en")))

it("covers every story", () => {
  expect(
    new Set(SCENES.map(({ story }) => `account-trouble--${story}`)),
  ).toEqual(new Set(entries.map(({ id }) => id)))
})

describe.each(["fr", "en"] as const)("in %s", (language) => {
  beforeEach(() => act(() => i18n.changeLanguage(language)))

  it.each(toCases(language))(
    "shows the texts of screens.md: $story $scene",
    async ({ story, scene, texts }) => {
      const view = await open(story, scene)
      expect(readTexts(view.container)).toEqual(
        expect.arrayContaining([...texts]),
      )
    },
  )

  describe.each(["ios", "android"] as const)("on %s", (os) => {
    usePlatform(os)

    it.each(SCENES)(
      "keeps every text and control in the dark, with the largest text: $story $scene",
      async ({ story, scene }) => {
        const usual = await open(story, scene)
        const texts = readTexts(usual.container)
        const buttons = usual.queryAllByRole("button").length
        await usual.unmount()
        expect(texts).not.toEqual([])

        mockScheme = "dark"
        mockFontScale = 3.1
        const view = await open(story, scene)
        expect(readTexts(view.container)).toEqual(texts)
        expect(view.queryAllByRole("button")).toHaveLength(buttons)
        for (const button of view.queryAllByRole("button"))
          expect(button).toHaveAccessibleName()
      },
    )
  })
})

it("says the tablet, on a tablet", async () => {
  await act(() => i18n.changeLanguage("fr"))
  for (const scene of ["sessionEnded", "updateRequired", "paused"]) {
    const view = await open("stopped-tablet", scene)
    expect(view.getByText(/cette tablette/)).toBeOnTheScreen()
    await view.unmount()
  }
})

it.each([
  ["fr", "apple", "Vous étiez connecté avec Apple : lea.m@example.fr"],
  ["fr", "appleHidden", "Vous étiez connecté avec Apple (adresse masquée)"],
  [
    "fr",
    "email",
    "Vous étiez connecté avec une adresse e-mail : lea.m@example.fr",
  ],
  ["en", "apple", "You were signed in with Apple: lea.m@example.fr"],
  ["en", "appleHidden", "You were signed in with Apple (hidden address)"],
  ["en", "email", "You were signed in with an email address: lea.m@example.fr"],
])(
  "in %s, never says that a student is still signed in: %s",
  async (language, scene, text) => {
    await act(() => i18n.changeLanguage(language))
    const texts = readTexts((await open("session", scene)).container)
    expect(texts).toContain(text)
    expect(texts.join()).not.toMatch(/Vous êtes connecté|You are signed in/)
  },
)
