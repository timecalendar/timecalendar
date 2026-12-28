import { render } from "@testing-library/react-native"
import {
  createStandInClient,
  IDENTITIES,
  STATES,
} from "@timecalendar/client-core/sync/testing"

import { AccountProvider } from "@/features/account/data"
import i18n from "@/i18n"
import { readTexts } from "@/test-support/read-texts"

import { AccountCard } from "./account-card"
import { SyncRunning } from "./sync-running"
import type { RunningState } from "./sync-state"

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

describe("while the sync works", () => {
  async function read(state: Partial<RunningState>, language = "fr") {
    await i18n.changeLanguage(language)
    const view = await render(
      <SyncRunning
        state={{ ...STATES.upToDate, lastSyncAt, ...state } as RunningState}
      />,
    )
    return readTexts(view.container)
  }

  it("says that everything is in the account, and since when", async () => {
    expect(await read({})).toEqual([
      "À jour",
      "Dernière synchronisation à 10:42",
    ])
  })

  it("says how many edits wait, and not that it is up to date", async () => {
    expect(await read({ ...STATES.waiting, lastSyncAt })).toEqual([
      "3 modifications à envoyer",
      "Enregistré sur ce téléphone",
    ])
  })

  it.each([
    ["fr", "1 modification à envoyer"],
    ["en", "1 change to send"],
  ])("speaks of one edit in the singular: %s", async (language, text) => {
    const texts = await read({ ...STATES.waiting, waiting: 1 }, language)
    expect(texts[0]).toBe(text)
  })

  it.each([
    // 23:30 the day before, in Paris.
    [
      "2026-12-23T22:30:00.000Z",
      "Dernière synchronisation le 23 décembre à 23:30",
    ],
    [
      "2026-12-01T09:42:00.000Z",
      "Dernière synchronisation le 1er décembre à 10:42",
    ],
  ])("gives the date of a sync of another day: %s", async (at, text) => {
    expect(await read({ lastSyncAt: at })).toEqual(["À jour", text])
  })

  it("says nothing of a sync that never happened", async () => {
    expect(await read({ lastSyncAt: null })).toEqual(["À jour"])
  })
})

describe("the account", () => {
  async function read(state: Parameters<typeof AccountCard>[0]["state"]) {
    const view = await render(
      <AccountProvider
        value={{
          client: createStandInClient(),
          identity: IDENTITIES.google,
          signIn: jest.fn(),
        }}
      >
        <AccountCard identity={IDENTITIES.google} state={state} />
      </AccountProvider>,
    )
    return readTexts(view.container)
  }

  it("does not repeat what the top of the screen says", async () => {
    expect(await read({ ...STATES.waiting, lastSyncAt })).toEqual([
      "lea.m@example.fr",
      "Signed in with Google",
      "What is saved",
    ])
  })

  it("says what waits when the sync has stopped", async () => {
    expect(
      await read({ ...STATES.sessionEnded, waiting: 2, lastSyncAt }),
    ).toEqual([
      "lea.m@example.fr",
      "Google, signed out",
      "2 changes to send",
      "Last synced at 10:42",
      "What is saved",
    ])
  })

  it("says when everything was last in order, with nothing to send", async () => {
    const texts = await read({ ...STATES.offline, waiting: 0, lastSyncAt })
    expect(texts.at(-2)).toBe("Last synced at 10:42")
  })
})
