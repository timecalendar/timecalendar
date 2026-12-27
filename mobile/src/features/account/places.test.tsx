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
// absent unless our server offers the account to this version of the app, or the
// phone already has one.
const PLACES = [
  // Receives the return of a sign-in. Shows nothing.
  "app/+native-intent.ts",
  // Registers the routes. Each one is guarded, tested below.
  "app/_layout.tsx",
  // Without a screen: it does nothing while a cut removal of the data waits.
  "features/background-refresh/data/refresh.ts",
  // Removing or renaming a calendar of an account sends nothing, and importing one does
  // not send the name. Without an account the requests and the names are as before:
  // `requests.test.tsx` and `import-name.test.tsx`.
  "features/calendar-sources/data/user-calendars/actions.ts",
  "features/calendar-sources/data/user-calendars/add-calendar.ts",
  "features/calendar-sources/data/user-calendars/rename.ts",
  // The question before it is deleted. Without an account it does not speak of one:
  // tested beside the screen.
  "features/calendar-sources/ui/user-calendar-detail-screen.tsx",
  // For developers only, tested below.
  "features/developer/ui/gallery-entries.ts",
  // On the item itself: too long for the account.
  "features/event-checklists/ui/event-checklist.tsx",
  // Sync is paused, or a deletion threw away a text. The second also without an account,
  // on a phone that kept the data of one: tested in `offers-kept.test.tsx`, with a phone
  // that never had any.
  "features/home/ui/home-screen.tsx",
  "features/personal-events/ui/personal-event-editor.tsx",
  // Reads whether the server offers to repeat an event, which arrives with the offer of
  // the account. Says nothing of an account.
  "features/personal-events/ui/repeat/use-form-repeat.ts",
  // The line of the first launch and the row of Settings, tested beside each screen.
  "features/school-selection/ui/school-picker-screen.tsx",
  "features/settings/ui/settings-screen.tsx",
  "features/subject-customization/ui/subject-editor.tsx",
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
  useNavigation: jest.requireActual("@/test-support/sheet-navigation")
    .mockUseNavigation,
}))

const SRC = path.join(__dirname, "../..")
// Its own files, and the helpers of the tests, which no student receives.
const OWN = /^(features\/account|app\/account|test-support)\//

// A route, a translation key or an import of the feature.
const MENTION = /["'`](\/?account["'`./?]|@\/features\/account["'`/])/

// The texts of `onboarding.connect` are about the website of the school.
const OWN_KEYS = /^(gallery\.account|account|onboarding\.connect)\./
// Only said in an account, tested beside the screen.
const SAID_IN_AN_ACCOUNT = ["userCalendars.delete.everywhere"]

const setVariant = (appVariant: string) => {
  Constants.expoConfig!.extra = { appVariant }
}

it("is mentioned in no other file", () => {
  const files = fs
    .readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    // Another test writes and removes these while this one runs.
    .filter((file) => !file.includes("-probe-"))
    .filter((file) => !OWN.test(file) && !file.startsWith("test-support/"))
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
  expect(others(en, /\baccounts?\b|\bsign(ed|ing)?[ -](in|out)\b/i)).toEqual(
    SAID_IN_AN_ACCOUNT,
  )
  expect(others(fr, /(un|votre|ce) compte\b|compte timecalendar/i)).toEqual(
    SAID_IN_AN_ACCOUNT,
  )
})

// The galleries are for developers only, tested below.
it("has no stand-in for the real client in the app that students get", () => {
  const files = fs
    .readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => /\.tsx?$/.test(file) && !file.startsWith("test-support/"))
    .filter((file) => !/\.(test|gallery|gallery\.test)\.tsx?$/.test(file))
  const usesStandIn = (file: string) =>
    /client-core\/(sync\/testing|test)/.test(
      fs.readFileSync(path.join(SRC, file), "utf8"),
    )
  expect(files).toContain("features/account/data/account-context.ts")
  expect(files.filter(usesStandIn)).toEqual([])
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
  expect(shown()).toEqual([
    "account",
    "account-joining",
    "account-leaving",
    "account-trouble",
  ])
})
