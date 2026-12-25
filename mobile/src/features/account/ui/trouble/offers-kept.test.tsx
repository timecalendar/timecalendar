/** @jest-environment ./jest/node-environment.js */

import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import {
  PHONE_SYNC_FORMAT,
  type SyncClient,
  type SyncState,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"
import { OFFERS } from "@timecalendar/client-core/sync/testing"

import { checklistItems, db, personalEvents, syncStorage } from "@/db"
import { AccountProvider } from "@/features/account/data"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { applyToPhone, SIGNED_IN, signIn } from "@/test-support/sync-memory"

import { HomeAccountLines, useHomeAccountLines } from "./home-lines"
import { OfferedTextsList } from "./offered-texts"

// The texts thrown away by a deletion, on a phone that leaves its account: the real
// engine and storage on a real database, without a network.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))

const none = () => Promise.resolve({ status: "none", isOffline: true } as const)

const [EVENT] = OFFERS.map(({ name: _, ...offer }) => ({
  ...offer,
  offeredAt: new Date().toISOString(),
}))
const NAME = "Dentiste"

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => clearAppDatabase(database))

const settle = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)))

const draws = jest.fn()
function Screens() {
  const lines = useHomeAccountLines()
  draws()
  return (
    <>
      <HomeAccountLines lines={lines} updatedText={undefined} />
      <OfferedTextsList device="phone" />
    </>
  )
}

/** The app starts, with nothing in memory. */
async function openApp() {
  const client = createSyncClient({
    storage: syncStorage,
    compare,
    server: SIGNED_IN.server,
    whenDeleted: "keepData",
    format: PHONE_SYNC_FORMAT,
    platform: {
      now: Date.now,
      newId: () => globalThis.crypto.randomUUID(),
      random: () => 0.5,
    },
    network: {
      sync: none,
      readAccount: none,
      startAccount: none,
      matchCalendars: none,
    },
  })
  await client.start()
  draws.mockClear()
  const view = await render(
    <AccountProvider
      value={{
        client,
        identity: null,
        signIn: () => Promise.resolve("unavailable"),
      }}
    >
      <Screens />
    </AccountProvider>,
  )
  await settle()
  return { client, view }
}

const press = async (testID: string) => {
  await act(async () => {
    await fireEvent.press(screen.getByTestId(testID))
  })
  await settle()
}

const onHome = () => screen.queryByTestId("home-offered-text") !== null
const inAccount = () => screen.queryByTestId("account-offers") !== null
const eventsHere = () =>
  db
    .select()
    .from(personalEvents)
    .all()
    .map(({ title }) => title)
const tasksHere = () => db.select().from(checklistItems).all().length

const offer = () => applyToPhone({ do: "offer", offer: EVENT! })

interface Way {
  name: string
  status: SyncState["status"]
  leave: (client: SyncClient) => Promise<unknown>
}

const WAYS: readonly Way[] = [
  {
    name: "signed out with the data kept",
    status: "signedOut",
    leave: (client) => client.signOut("keep"),
  },
  {
    name: "the account was deleted",
    status: "accountDeleted",
    leave: (client) => client.accountDeleted(),
  },
  {
    name: "the message about the deletion was closed",
    status: "signedOut",
    leave: async (client) => {
      await client.accountDeleted()
      await client.closeAccountDeleted()
    },
  },
]

/** A text is offered, the account leaves the phone, then the app is killed. */
async function leaveThenRestart({ status, leave }: Way) {
  await signIn()
  await offer()
  const { client, view } = await openApp()
  expect(onHome()).toBe(true)
  await act(async () => {
    await leave(client)
  })
  await settle()
  expect(client.getState().status).toBe(status)
  expect([onHome(), inAccount()]).toEqual([true, true])
  await view.unmount()
  await openApp()
  expect([onHome(), inAccount()]).toEqual([true, true])
}

describe.each(WAYS)("$name", (way) => {
  it.each([
    ["Home", "home-offered-text-restore"],
    ["the account screen", `account-offer-restore-${EVENT!.record}`],
  ])("restores the text on this phone from %s", async (_place, button) => {
    await leaveThenRestart(way)
    await press(button)
    expect([onHome(), inAccount()]).toEqual([false, false])
    expect(eventsHere()).toEqual([NAME])
    expect(tasksHere()).toBe(EVENT!.tasks.length)
  })

  it("closes the line of Home, and keeps the text in the account screen", async () => {
    await leaveThenRestart(way)
    await press("home-offered-text-close")
    expect([onHome(), inAccount()]).toEqual([false, true])
    await screen.unmount()
    await openApp()
    expect([onHome(), inAccount()]).toEqual([false, true])
    await press(`account-offer-restore-${EVENT!.record}`)
    expect(eventsHere()).toEqual([NAME])
  })
})

it("closes the line at once while signed in, where no state changes either", async () => {
  await signIn()
  await offer()
  await openApp()
  await press("home-offered-text-close")
  expect([onHome(), inAccount()]).toEqual([false, true])
})

it('is gone after "Remove"', async () => {
  await signIn()
  await offer()
  const { client, view } = await openApp()
  const list = await act(() => client.prepareSignOut())
  expect(list.count).toBe(1)
  await act(() => client.signOut("remove", list.revision))
  await settle()
  expect([onHome(), inAccount()]).toEqual([false, false])
  await view.unmount()
  await openApp()
  expect([onHome(), inAccount()]).toEqual([false, false])
})

it("shows nothing, draws once and writes nothing on a phone that never had an account", async () => {
  const before = dump(database)
  await openApp()
  expect(screen.toJSON()).toBeNull()
  expect(draws).toHaveBeenCalledTimes(1)
  expect(dump(database)).toEqual(before)
})

describe("two texts of one deleted event", () => {
  const EARLIER = "earlier"
  const texts = [
    { ...EVENT!, fields: { ...EVENT!.fields, description: "Bring the X-ray" } },
    {
      ...EVENT!,
      record: EARLIER,
      fields: { ...EVENT!.fields, description: "Ask about the bill" },
      tasks: [],
    },
  ]
  const setUp = async () => {
    await signIn()
    for (const offered of texts)
      await applyToPhone({ do: "offer", offer: offered })
    return openApp()
  }

  it("restores the one of the button, and leaves the other", async () => {
    const { client } = await setUp()
    await press(`account-offer-restore-${EARLIER}`)
    expect(await client.listOffers()).toEqual([
      expect.objectContaining({ record: EVENT!.record }),
    ])
    expect(screen.queryByTestId(`account-offer-${EARLIER}`)).toBeNull()
    expect(eventsHere()).toEqual([NAME])
  })

  it("never shows the same line on Home after a press", async () => {
    await setUp()
    const readHome = () =>
      within(screen.getByTestId("home-offered-text"))
        .getAllByText(/./u)
        .map(({ props }) => String(props["children"]))
    const first = readHome()
    await press("home-offered-text-restore")
    const second = readHome()
    expect(second).not.toEqual(first)
    expect(first.join(" ")).toContain("Bring the X-ray")
    expect(second.join(" ")).toContain("Ask about the bill")
    await press("home-offered-text-restore")
    expect(onHome()).toBe(false)
    expect(eventsHere()).toEqual([NAME, NAME])
  })
})
