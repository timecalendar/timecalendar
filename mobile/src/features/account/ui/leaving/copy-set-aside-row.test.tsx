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
  type SignOutList,
  type SyncClient,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"
import { Alert, StyleSheet, type TextStyle } from "react-native"

import { db, personalEvents, syncStorage, writeStudentEdits } from "@/db"
import { AccountProvider } from "@/features/account/data"
import { AccountContent } from "@/features/account/ui/account-content"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { applyToPhone, SIGNED_IN, signIn } from "@/test-support/sync-memory"
import { insertPersonalEvent } from "@/test-support/task-database"
import { Colors } from "@/theme"

// The account screen of a phone with a copy set aside and nobody signed in: the real
// engine and storage on a real database, without a network.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}))
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

const ROW = "account-put-back"
const DAY = 24 * 60 * 60 * 1000
const BODY = "It will replace what this phone shows."
const ONE_ITEM =
  "1 item on this phone is not in any account. If you continue, it will be lost."
const THREE_ITEMS =
  "3 items on this phone are not in any account. If you continue, they will be lost."

const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined)
const none = () => Promise.resolve({ status: "none", isOffline: true } as const)

let database: NodeExpoDatabase
let now = 0

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  alert.mockClear()
  now = Date.now()
})
afterEach(async () => {
  mockScheme = "light"
  stackToolbarMock.reset()
  await act(() => i18n.changeLanguage("en"))
})

const settle = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)))
const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID))
  await settle()
}
const answer = async (label: string) => {
  const button = alert.mock.lastCall![2]!.find(({ text }) => text === label)
  await act(() => button!.onPress!())
  await settle()
}
const here = () =>
  db
    .select()
    .from(personalEvents)
    .all()
    .map(({ uid }) => uid)
    .sort()

const add = (...uids: readonly string[]) =>
  writeStudentEdits(
    uids.map((record) => ({
      do: "create",
      kind: "personalEvent",
      record,
      fields: {
        title: "Dentist",
        color: "#112233",
        time: {
          startsAt: "2027-01-11T08:00:00Z",
          endsAt: "2027-01-11T10:00:00Z",
        },
      },
    })),
  )

/** The events of before are set aside, and the phone shows those made since. */
async function joinWithoutAdding(...shown: readonly string[]) {
  insertPersonalEvent("before")
  await signIn()
  const savedAt = new Date(now).toISOString()
  await applyToPhone(
    { do: "setAside", savedAt },
    { do: "erase", parts: ["records"] },
  )
  if (shown.length > 0) add(...shown)
}

async function openScreen(change: Partial<SyncClient> = {}) {
  const engine = createSyncClient({
    storage: syncStorage,
    compare,
    server: SIGNED_IN.server,
    whenDeleted: "keepData",
    format: PHONE_SYNC_FORMAT,
    platform: {
      now: () => now,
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
  await engine.start()
  const client = { ...engine, ...change }
  const view = await render(
    <AccountProvider
      value={{
        client,
        identity: null,
        signIn: () => Promise.resolve("unavailable"),
      }}
    >
      <AccountContent />
    </AccountProvider>,
  )
  await settle()
  return { client, view }
}

const leave = async (work: Promise<unknown>) => {
  await act(() => work)
  await settle()
}

it("is on the screen signed out, and before and after the notice of a deleted account", async () => {
  await joinWithoutAdding()
  const { client } = await openScreen()
  // Signed in, the sheet of signing out has it.
  expect(screen.queryByTestId(ROW)).toBeNull()

  await leave(client.accountDeleted())
  expect(client.getState().status).toBe("accountDeleted")
  expect(screen.getByTestId(ROW)).toBeOnTheScreen()

  await leave(client.closeAccountDeleted())
  expect(client.getState().status).toBe("signedOut")
  expect(screen.getByTestId(ROW)).toBeOnTheScreen()
  expect(
    screen.getByText("Set aside on this phone for 30 days, then erased."),
  ).toBeOnTheScreen()
})

it("is absent without a copy, and once the copy is 30 days old", async () => {
  const phone = await openScreen()
  expect(phone.client.getState().status).toBe("signedOut")
  expect(screen.queryByTestId(ROW)).toBeNull()
  await phone.view.unmount()

  await joinWithoutAdding()
  const joined = await openScreen()
  await leave(joined.client.signOut("keep"))
  expect(screen.getByTestId(ROW)).toBeOnTheScreen()
  await joined.view.unmount()

  now += 30 * DAY + 1
  await openScreen()
  expect(screen.queryByTestId(ROW)).toBeNull()
})

it.each([
  [[], BODY],
  [["mine"], `${BODY} ${ONE_ITEM}`],
  [["mine", "mine-2", "mine-3"], `${BODY} ${THREE_ITEMS}`],
])("asks first with %j on the phone, then puts back", async (shown, text) => {
  await joinWithoutAdding(...shown)
  const { client } = await openScreen()
  await leave(client.signOut("keep"))

  await press(ROW)
  expect(alert).toHaveBeenCalledTimes(1)
  expect(alert.mock.lastCall![0]).toMatch(
    /^Put back the data from before \d+ \w+\?$/,
  )
  expect(alert.mock.lastCall![1]).toBe(text)
  await answer("Cancel")
  expect(here()).toEqual(shown)

  await press(ROW)
  expect(here()).toEqual(shown)
  await answer("Put back")
  expect(alert).toHaveBeenCalledTimes(2)
  expect(here()).toEqual(["before"])
  expect(client.getState()).toMatchObject({ status: "signedOut" })
  expect(screen.queryByTestId(ROW)).toBeNull()
})

it("puts back after a deleted account, whose notice goes too", async () => {
  await joinWithoutAdding("mine")
  const { client } = await openScreen()
  await leave(client.accountDeleted())
  await press(ROW)
  await answer("Put back")
  expect(here()).toEqual(["before"])
  expect(screen.queryByTestId("account-deleted")).toBeNull()
})

it("asks again after an edit made meanwhile, and not after a refresh", async () => {
  await joinWithoutAdding("mine")
  const { client } = await openScreen()
  await leave(client.signOut("keep"))
  await press(ROW)
  add("mine-2", "mine-3")
  await answer("Put back")
  expect(here()).toEqual(["mine", "mine-2", "mine-3"])
  expect(alert).toHaveBeenCalledTimes(2)
  expect(alert.mock.lastCall![1]).toBe(`${BODY} ${THREE_ITEMS}`)

  // The same items: the student was told of each one.
  db.update(personalEvents).set({ exportedAt: "2026-12-25" }).run()
  await answer("Put back")
  expect(alert).toHaveBeenCalledTimes(2)
  expect(here()).toEqual(["before"])
})

it("says that nothing changed when it fails, and tries again", async () => {
  jest.spyOn(console, "error").mockImplementation(() => undefined)
  await joinWithoutAdding("mine")
  const { client } = await openScreen()
  await leave(client.signOut("keep"))
  await press(ROW)
  database.onExecute = (source) => {
    if (/^\s*insert/iu.test(source)) throw new Error("disk full")
  }
  await answer("Put back")
  expect(
    screen.getByText(
      "The data could not be put back. Nothing changed. Try again.",
    ),
  ).toBeOnTheScreen()
  expect(here()).toEqual(["mine"])

  database.onExecute = undefined
  await press(ROW)
  expect(screen.queryByTestId("account-put-back-problem")).toBeNull()
  await answer("Put back")
  expect(here()).toEqual(["before"])
})

it("does not ask over another screen", async () => {
  let end: (list: SignOutList) => void = () => undefined
  await joinWithoutAdding("mine")
  const { client, view } = await openScreen({
    prepareSignOut: () => new Promise((resolve) => (end = resolve)),
  })
  await leave(client.signOut("keep"))
  await press(ROW)
  await view.unmount()
  end({ waiting: [], refused: [], offered: [], count: 0, revision: 1 })
  await settle()
  expect(alert).not.toHaveBeenCalled()
  expect(here()).toEqual(["mine"])
})

it("asks in French with the words of screens.md", async () => {
  await act(() => i18n.changeLanguage("fr"))
  await joinWithoutAdding("mine", "mine-2", "mine-3")
  const { client } = await openScreen()
  await leave(client.signOut("keep"))
  expect(
    screen.getByText(
      "Mises de côté sur ce téléphone pendant 30 jours, puis effacées.",
    ),
  ).toBeOnTheScreen()
  await press(ROW)
  const [title, body, buttons] = alert.mock.lastCall!
  expect(title).toMatch(/^Remettre les données d’avant le \d+ \S+ \?$/)
  expect(body).toBe(
    "Elles remplaceront ce que montre ce téléphone. 3 éléments de ce téléphone ne sont dans aucun compte. Si vous continuez, ils seront perdus.",
  )
  expect(buttons!.map(({ text }) => text)).toEqual(["Annuler", "Remettre"])
})

describe.each([
  ["ios", "destructiveAction"],
  ["android", "text"],
] as const)("on %s", (os, color) => {
  usePlatform(os)

  it.each(["light", "dark"] as const)(
    `paints the row with ${color}, %s`,
    async (scheme) => {
      mockScheme = scheme
      await joinWithoutAdding()
      const { client } = await openScreen()
      await leave(client.signOut("keep"))
      const label = within(screen.getByTestId(ROW)).getByText(/^Put back/)
      expect(StyleSheet.flatten(label.props.style as TextStyle)?.color).toBe(
        Colors[scheme][color],
      )
    },
  )
})
