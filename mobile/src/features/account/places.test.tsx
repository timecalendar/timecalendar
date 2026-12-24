import { render } from "@testing-library/react-native"
import Constants from "expo-constants"
import fs from "node:fs"
import path from "node:path"
import type { ComponentType } from "react"

import { developerGalleryEntries } from "@/features/developer/ui/gallery-entries"
import { useLeaveToHome } from "@/hooks/use-leave-to-home"
import en from "@/i18n/locales/en.json"
import fr from "@/i18n/locales/fr.json"

// Decision D12: the places that may mention the account, and no other. Each one is
// absent unless our server offers the account to this version of the app. T30 adds the
// line of Home and the dialog that deletes a calendar.
const PLACES = [
  // Receives the return of a sign-in. Shows nothing.
  "app/+native-intent.ts",
  // Registers the routes. Each one is guarded, tested below.
  "app/_layout.tsx",
  // For developers only, tested below.
  "features/developer/ui/gallery-entries.ts",
  // The line of the first launch and the row of Settings, tested beside each screen.
  "features/school-selection/ui/school-picker-screen.tsx",
  "features/settings/ui/settings-screen.tsx",
  // Shows nothing, and starts nothing without an account.
  "features/sync/data/runtime.tsx",
]

const mockOffered = jest.fn<boolean | null, []>()
jest.mock("@/features/account/data/use-is-account-offered", () => ({
  useIsAccountOffered: () => mockOffered(),
}))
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
    "%s opens only when the server offers the account",
    async (route) => {
      const { default: Screen } = jest.requireActual<{
        default: ComponentType
      }>(path.join(folder, route))
      mockOffered.mockReturnValue(false)
      const view = await render(<Screen />)
      expect(view.toJSON()).toBeNull()
      expect(useLeaveToHome).toHaveBeenCalledTimes(1)

      // The first answer is on its way: not yet Home, and nothing to see.
      jest.mocked(useLeaveToHome).mockClear()
      mockOffered.mockReturnValue(null)
      const waiting = await render(<Screen />)
      expect(waiting.toJSON()).toBeNull()

      mockOffered.mockReturnValue(true)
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
