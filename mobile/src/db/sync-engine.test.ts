/** @jest-environment ./jest/node-environment.js */
import {
  type CalendarOnServer,
  type Change,
  type LiveRecord,
  PHONE_SYNC_FORMAT,
  type SyncAnswer,
  type SyncNetwork,
  type SyncRequest,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"

import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { withoutKnowing } from "@/test-support/older-version"
import {
  applyToPhone,
  readQueue,
  SIGNED_IN,
  signIn,
} from "@/test-support/sync-memory"

import {
  newId,
  readRecord,
  type StudentEdit,
  syncStorage,
  writeDeviceData,
  writeStudentEdits,
} from "./index"
import { runMigrations } from "./migrate"

// The engine on the storage of this phone, with a server that has one account.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => clearAppDatabase(database))

const event = (record: string, title = "Dentiste") =>
  ({
    do: "create",
    kind: "personalEvent",
    record,
    fields: {
      title,
      color: "#112233",
      time: {
        startsAt: "2027-01-11T08:00:00Z",
        endsAt: "2027-01-11T10:00:00Z",
      },
    },
  }) satisfies StudentEdit

const onServer = (id: string): CalendarOnServer => ({
  id,
  token: `token-${id}`,
  name: "L3 Info",
  schoolName: null,
  lastUpdatedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-09-01T00:00:00.000Z",
})

/**
 * An account in memory, and what each request asked. `whileAsked` runs while the
 * device waits for the first answer. The next requests then find no network. It
 * does not know the fields of `refuses`: the others of the change are saved.
 */
function openAccount(
  content: readonly LiveRecord[],
  {
    whileAsked,
    refuses = [],
  }: { whileAsked?: () => void; refuses?: readonly string[] } = {},
) {
  const requests: SyncRequest[] = []
  const records = new Map(content.map((item) => [item.record, item]))
  let position = SIGNED_IN.position

  const write = ({ id, kind, record, set, ...change }: Change) => {
    position += 1
    const present = records.get(record)
    const link = "link" in change ? change.link : undefined
    if ("delete" in change) {
      records.delete(record)
      return { id, status: "ok" as const, version: position }
    }
    const refused = refuses.filter((field) => field in (set ?? {}))
    const accepted = Object.fromEntries(
      Object.entries(set ?? {}).filter(([field]) => !refuses.includes(field)),
    )
    records.set(record, {
      ...present,
      kind,
      record,
      fields: { ...present?.fields, ...accepted },
      version: position,
      ...(link && { calendar: onServer(link.replace("token-", "")) }),
    } as LiveRecord)
    return {
      id,
      status: "ok" as const,
      version: position,
      ...(refused.length > 0 && {
        refused: refused.map((field) => ({
          field,
          reason: "unknown_field" as const,
        })),
      }),
    }
  }
  const offline = async () => ({ status: "none", isOffline: true }) as const
  const sync = async (request: SyncRequest) => {
    requests.push(request)
    if (whileAsked && requests.length > 1) return offline()
    whileAsked?.()
    const results = request.changes.map(write)
    const answer: SyncAnswer = {
      epoch: SIGNED_IN.epoch,
      restart: false,
      restores: request.position === 0 ? [] : null,
      results,
      records: [...records.values()].filter(
        ({ version }) => version > request.position,
      ),
      position,
      more: false,
      count: records.size,
    }
    return { status: "ok", answer } as const
  }
  const network: SyncNetwork = {
    sync,
    readAccount: offline,
    startAccount: offline,
    matchCalendars: async () => ({ status: "ok", answer: { matches: [] } }),
  }
  const open = async (server = SIGNED_IN.server) => {
    const client = createSyncClient({
      storage: syncStorage,
      network,
      platform: { now: Date.now, newId, random: () => 0.5 },
      server,
      whenDeleted: "keepData",
      format: PHONE_SYNC_FORMAT,
      compare,
    })
    await client.start()
    return client
  }
  const changes = () => requests.flatMap((request) => request.changes)
  const read = (record: string) => records.get(record)?.fields
  return { open, requests, changes, read }
}

const inAccount = ({ kind, record, fields }: ReturnType<typeof event>) =>
  ({ kind, record, fields, version: 5 }) as LiveRecord

it("sends an edit with the value that the phone has now, then empties the queue", async () => {
  await signIn()
  writeStudentEdits([event("event-1")])
  writeStudentEdits([
    {
      do: "change",
      kind: "personalEvent",
      record: "event-1",
      fields: { exam: "forced" },
    },
  ])
  const account = openAccount([])
  await (await account.open()).syncNow()
  expect(account.changes()).toEqual([
    expect.objectContaining({
      record: "event-1",
      set: expect.objectContaining({ title: "Dentiste" }),
    }),
    expect.objectContaining({ record: "event-1", set: { exam: "yes" } }),
  ])
  expect(await readQueue()).toEqual([])
})

it("sends an edit of a field that the version before did not know", async () => {
  await signIn()
  const { kind, record, fields } = event("event-1")
  const account = openAccount([
    {
      kind,
      record,
      fields: { ...fields, location: "B12" },
      version: SIGNED_IN.position + 1,
    } as LiveRecord,
  ])
  await withoutKnowing("personalEvent", "location", async () => {
    await (await account.open()).syncNow()
  })
  await runMigrations()
  const client = await account.open()
  await client.syncNow()
  // The start itself was no edit.
  expect(account.changes()).toEqual([])

  writeStudentEdits([
    { do: "change", kind, record, fields: { location: "Typed" } },
  ])
  await client.syncNow()
  expect(account.changes()).toEqual([
    expect.objectContaining({ record, set: { location: "Typed" } }),
  ])
  expect((await syncStorage.read("all")).records[0]?.fields).toMatchObject({
    location: "Typed",
  })
})

it("keeps the last value of the account when it is the one of a column left behind", async () => {
  await signIn()
  const { kind, record, fields } = event("event-1")
  const receive = async (location: string) => {
    const version = SIGNED_IN.position + 1
    const item = { kind, record, fields: { ...fields, location }, version }
    await (await openAccount([item as LiveRecord]).open()).syncNow()
  }
  await receive("B12")
  await withoutKnowing("personalEvent", "location", () => receive("C3"))
  database.onExecute = (source) => {
    if (source.startsWith('update "personal_events"'))
      throw new Error("database or disk is full")
  }
  await runMigrations()
  database.onExecute = undefined

  await receive("B12")
  await runMigrations()
  expect((await syncStorage.read("all")).records[0]?.fields).toMatchObject({
    location: "B12",
  })
  expect(readRecord("personalEvent", record)).toMatchObject({ location: "B12" })
})

it("downloads everything when the tables were emptied by accident, and deletes nothing elsewhere", async () => {
  const events = ["event-1", "event-2", "event-3"].map((id) => event(id))
  writeDeviceData(events)
  await signIn()
  database.sqlite.exec("DELETE FROM personal_events")

  const account = openAccount(events.map(inAccount))
  await (await account.open()).syncNow()

  expect(account.requests.some(({ position }) => position === 0)).toBe(true)
  expect(account.changes()).toEqual([])
  const { records, queue } = await syncStorage.read("all")
  expect(records.map(({ record }) => record)).toEqual([
    "event-1",
    "event-2",
    "event-3",
  ])
  expect(queue).toEqual([])
})

describe("an event deleted then brought back, with a field that only a newer version knows", () => {
  const repeat = { every: "week", until: "2027-06-30" }
  const { kind, record, fields } = event("event-1")

  it.each([false, true])(
    "sends the field in the creation (refused by the server: %s)",
    async (isRefused) => {
      await signIn()
      const account = openAccount([], {
        refuses: isRefused ? ["repeat"] : [],
      })
      await applyToPhone({
        do: "put",
        kind,
        record,
        fields: { ...fields, repeat },
      })
      const { undo } = writeStudentEdits([{ do: "delete", kind, record }])
      const [back] = writeStudentEdits(undo).records
      await (await account.open()).syncNow()

      expect(account.changes()).toEqual([
        expect.objectContaining({ record: "event-1", delete: true }),
        expect.objectContaining({
          record: back!.record,
          set: { ...fields, repeat },
        }),
      ])
      // Refused or not, the event is in the account, and whole on this phone.
      const { records } = await syncStorage.read("all")
      expect(records).toEqual([
        expect.objectContaining({
          record: back!.record,
          fields: { ...fields, repeat },
        }),
      ])
      expect(account.read(back!.record)).toEqual(
        isRefused ? fields : { ...fields, repeat },
      )
    },
  )
})

it("sends nothing to another server than the one of the queue", async () => {
  await signIn()
  writeStudentEdits([event("event-1")])
  const account = openAccount([])
  await (await account.open("https://preview.example.org")).syncNow()
  expect(account.requests).toEqual([])
  expect(await readQueue()).toHaveLength(1)
})

describe("a calendar that the server lost, added again", () => {
  const calendar = {
    do: "create",
    kind: "calendar",
    record: "sub-1",
    fields: { name: "Mon L3", visible: true },
    calendar: onServer("1"),
  } satisfies StudentEdit
  const addAgain = () => {
    writeStudentEdits([{ ...calendar, calendar: onServer("2") }])
  }
  const lost = (version: number) =>
    ({
      kind: "calendar",
      record: "sub-1",
      fields: calendar.fields,
      calendar: null,
      version,
    }) as LiveRecord
  const readCalendar = async () =>
    (await syncStorage.read("all")).records[0]?.calendar
  beforeEach(async () => {
    writeDeviceData([
      calendar,
      { ...calendar, do: "change", fields: {}, calendar: null },
    ])
    await signIn()
  })

  it("sends the new link once, and keeps the calendar that it gives", async () => {
    addAgain()
    const account = openAccount([lost(5)])
    await (await account.open()).syncNow()
    expect(account.changes()).toEqual([
      expect.objectContaining({
        record: "sub-1",
        link: "token-2",
        set: { visible: true },
      }),
    ])
    expect(await readQueue()).toEqual([])
    expect(await readCalendar()).toEqual(onServer("2"))
  })

  it("stays when an older answer says that there is no calendar", async () => {
    const account = openAccount([lost(SIGNED_IN.position + 1)], {
      whileAsked: addAgain,
    })
    await (await account.open()).syncNow()
    expect(await readQueue()).toEqual(["create calendar sub-1 visible"])
    expect(await readCalendar()).toEqual(onServer("2"))
  })
})
