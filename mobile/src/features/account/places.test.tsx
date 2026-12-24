import { render } from "@testing-library/react-native"
import Constants from "expo-constants"
import fs from "node:fs"
import path from "node:path"
import type { ComponentType } from "react"

import { developerGalleryEntries } from "@/features/developer/ui/gallery-entries"
import { useLeaveToHome } from "@/hooks/use-leave-to-home"
import en from "@/i18n/locales/en.json"
import fr from "@/i18n/locales/fr.json"

// Decision D12: the places that may mention the account, and no other. Today no
// student can reach any of them. T25 adds the row of Settings and the line of the
// first launch, T30 the line of Home and the dialog that deletes a calendar.
const PLACES = [
  // Registers the routes. Each one is guarded, tested below.
  "app/_layout.tsx",
  // For developers only, tested below.
  "features/developer/ui/gallery-entries.ts",
]

jest.mock("expo-constants", () => ({ expoConfig: { extra: {} } }))
jest.mock("@/hooks/use-leave-to-home", () => ({ useLeaveToHome: jest.fn() }))
jest.mock("expo-router", () => ({
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  router: { canDismiss: () => false, push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({}),
}))

const SRC = path.join(__dirname, "../..")
const OWN = /^(features|app)\/account\//

// A route, a translation key or an import of the feature.
const MENTION = /["'`](\/?account["'`./?]|@\/features\/account["'`/])/

// The texts of `onboarding.connect` are about the website of the school.
const OWN_KEYS = /^(gallery\.account|account|onboarding\.connect)\./

const setVariant = (appVariant: string) => {
  Constants.expoConfig!.extra = { appVariant }
}

it("is mentioned in no other file", () => {
  const files = fs
    .readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) => !OWN.test(file))
  const mentions = files.filter((file) =>
    MENTION.test(fs.readFileSync(path.join(SRC, file), "utf8")),
  )
  expect(files.length).toBeGreaterThan(100)
  expect(mentions.sort()).toEqual(PLACES)
})

it("is mentioned in no text of another screen", () => {
  const others = (catalog: Record<string, string>, words: RegExp) =>
    Object.keys(catalog).filter(
      (key) => !OWN_KEYS.test(key) && words.test(catalog[key] ?? ""),
    )
  expect(others(en, /\baccounts?\b|\bsign(ed|ing)?[ -](in|out)\b/i)).toEqual([])
  expect(others(fr, /(un|votre) compte\b|compte timecalendar/i)).toEqual([])
})

describe("the routes of the account", () => {
  const folder = path.join(SRC, "app/account")

  it.each(fs.readdirSync(folder))(
    "%s opens in a development build only",
    async (route) => {
      const { default: Screen } = jest.requireActual<{
        default: ComponentType
      }>(path.join(folder, route))
      setVariant("production") // the preview and the store apps
      const view = await render(<Screen />)
      expect(view.toJSON()).toBeNull()
      expect(useLeaveToHome).toHaveBeenCalled()

      jest.mocked(useLeaveToHome).mockClear()
      setVariant("development")
      await render(<Screen />)
      expect(useLeaveToHome).not.toHaveBeenCalled()
    },
  )
})

it("is absent from the gallery of the preview app", () => {
  const shown = () => [
    ...new Set(
      developerGalleryEntries()
        .map(({ metaId }) => metaId)
        .filter((id) => id.startsWith("account")),
    ),
  ]
  setVariant("production")
  expect(shown()).toEqual([])
  setVariant("development")
  expect(shown()).toEqual(["account", "account-joining", "account-leaving"])
})
