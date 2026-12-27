import { render } from "@testing-library/react-native"
import type { SyncDetails, SyncStatus } from "@timecalendar/client-core/sync"
import { STATES } from "@timecalendar/client-core/sync/testing"

import i18n from "@/i18n"

import { LastSync } from "./last-sync"

jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual<object>("@/features/settings/prefs"),
  useDisplayZone: () => "Europe/Paris",
}))
jest.mock("@/hooks/use-uses-24-hour-clock", () => ({
  useUses24HourClock: () => true,
}))

const lastSyncAt = "2026-12-24T09:42:00.000Z"
beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-24T12:00:00.000Z") })
})
afterEach(async () => {
  jest.useRealTimers()
  await i18n.changeLanguage("en")
})

type Shown = SyncDetails & { status: SyncStatus }
async function show(state: Partial<Shown>, language = "fr") {
  await i18n.changeLanguage(language)
  const view = await render(
    <LastSync
      state={{ ...STATES.upToDate, lastSyncAt, ...state }}
      deviceKind="phone"
    />,
  )
  const has = (text: string) => expect(view.getByText(text)).toBeOnTheScreen()
  return { view, has }
}

it("says that everything is in the account, and since when", async () => {
  const { view, has } = await show({})
  has("À jour. Dernière synchronisation à 10:42.")
  expect(view.queryByTestId("account-sync-waiting")).toBeNull()
})

it("says how many edits wait, and does not say up to date", async () => {
  const { has } = await show({ ...STATES.waiting, lastSyncAt })
  has(
    "3 modifications en attente d’envoi. Elles sont enregistrées sur ce téléphone.",
  )
  has("Dernière synchronisation à 10:42.")
})

it("speaks of one edit in the singular, in English too", async () => {
  const french = await show({ ...STATES.waiting, lastSyncAt, waiting: 1 })
  french.has(
    "1 modification en attente d’envoi. Elle est enregistrée sur ce téléphone.",
  )
  await french.view.unmount()
  const english = await show(
    { ...STATES.waiting, lastSyncAt, waiting: 1 },
    "en",
  )
  english.has("1 change waiting to be sent. It is saved on this phone.")
})

it("gives the date of a sync of another day", async () => {
  // 23:30 the day before, in Paris.
  const { has } = await show({ lastSyncAt: "2026-12-23T22:30:00.000Z" })
  has("À jour. Dernière synchronisation le 23 décembre à 23:30.")
})

it("says nothing of a sync that never happened", async () => {
  const { view } = await show({ lastSyncAt: null })
  expect(view.queryByTestId("account-sync-last")).toBeNull()
})

it("gives the support code, with the last error next to it", async () => {
  const fine = await show({ supportCode: "0D52-1F3A" })
  fine.has("0D52-1F3A")
  await fine.view.unmount()
  const failed = await show({
    supportCode: "0D52-1F3A",
    lastError: "NO_ANSWER",
  })
  failed.has("0D52-1F3A NO_ANSWER")
})

it("writes the first of a month with its rank", async () => {
  const { has } = await show({ lastSyncAt: "2026-12-01T09:42:00.000Z" })
  has("À jour. Dernière synchronisation le 1er décembre à 10:42.")
})
