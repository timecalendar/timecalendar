import "fake-indexeddb/auto"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { Dexie } from "dexie"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { Backend } from "../../calendar/store/workspaceBackend"
import {
  ACCOUNT_TABLES_1,
  openOlder,
  putOlder,
  type RowsByTable,
} from "../../calendar/testing/olderDatabase"
import { openAccountDatabase } from "./accountDatabase"
import {
  ACCOUNT_TABLES,
  type AccountRows,
  type AccountTable,
  recordKey,
} from "./accountRows"

// The rows are those that the website of 24 December 2026 wrote: an account whose events
// repeat came back empty from a restored server, and the page closed before it could
// send them again.

const NAME = "tc-account-test"
const SERIES = "7a1f2c3d-0000-4000-8000-000000000001"
const CHANGED = getDerivedId("changedDate", SERIES, "2027-01-18")
const MARK = getDerivedId("dateMark", SERIES, "2027-01-25")

const record = (kind: string, id: string, fields: object) => ({
  key: recordKey({ kind, record: id }),
  kind,
  record: id,
  fields,
})
const series = record("personalEvent", SERIES, {
  title: "Basket",
  color: "#112233",
  time: { endsAt: "2027-01-11T10:00:00Z", startsAt: "2027-01-11T08:00:00Z" },
  repeat: {
    from: "2027-01-11",
    unit: "week",
    zone: "Europe/Paris",
    every: 1,
    shift: 0,
    until: null,
    weekdays: null,
  },
})
const changed = record("personalEvent", CHANGED, {
  title: "Match",
  color: "#112233",
  time: { endsAt: "2027-01-18T10:00:00Z", startsAt: "2027-01-18T08:00:00Z" },
  partOf: { day: "2027-01-18", event: SERIES },
})
const mark = {
  ...record("dateMark", MARK, {
    date: { day: "2027-01-25", event: SERIES },
    hidden: true,
    // Of a version newer than both.
    reason: "holidays",
  }),
  local: { newer: 1 },
}
const sticker = record("sticker", "s1", { text: "Bravo" })

const queueRow = (
  { kind, record: id, fields }: typeof series,
  order: number,
) => ({
  kind,
  record: id,
  id: `edit-${order}`,
  action: "create",
  fields: Object.keys(fields),
  at: null,
  seen: 0,
  replaces: [],
  accepted: null,
  refused: [],
  order,
})

const ROWS = {
  personalEvent: [changed, series],
  otherKinds: [mark, sticker],
  queue: [queueRow(series, 1), queueRow(changed, 2), queueRow(mark, 3)],
  aside: [mark, series],
  state: [
    {
      key: "memory",
      value: {
        status: "on",
        account: "8c45c556-2e2c-4201-8cfb-e8458adcbf6c",
        person: "00000000000000000000000000000041",
        server: "https://api.example.org",
        epoch: "b33c913d-fe84-499d-b1b0-c992948ec98d",
        position: 0,
        restores: [],
        format: 1,
        lastSyncAt: "2026-12-24T19:12:42.287Z",
        stopped: null,
        lastError: "NO_ANSWER",
        countDifference: null,
      },
    },
    { key: "revision", value: 13 },
    { key: "setAside", value: { savedAt: "2026-12-24T19:00:00.000Z" } },
    { key: "status", value: "open" },
  ],
} satisfies RowsByTable
const EMPTY = {
  calendar: [],
  subject: [],
  classMark: [],
  task: [],
  downloaded: [],
  offers: [],
  timetables: [],
  meta: [],
}

const fail = () => {
  throw new Error("Not expected")
}
const opened: Backend<AccountRows>[] = []
const open = async (onOutdated: () => void = fail) => {
  const tab = await openAccountDatabase(NAME, onOutdated, fail)
  opened.push(tab)
  return tab
}
const openBefore = () => openOlder(NAME, 10, ACCOUNT_TABLES_1)

const readAll = (tab: Backend<AccountRows>) =>
  tab.transaction(async ({ all }) => {
    const rows: Partial<Record<AccountTable, unknown[]>> = {}
    for (const table of ACCOUNT_TABLES) rows[table] = await all(table)
    return rows
  })
const byKey = (rows: Partial<Record<string, readonly unknown[]>>) =>
  Object.fromEntries(
    Object.entries(rows).map(([table, all]) => [table, new Set(all)]),
  )
const UPDATED = byKey({
  ...EMPTY,
  ...ROWS,
  otherKinds: [sticker],
  dateMark: [mark],
})

afterEach(async () => {
  vi.restoreAllMocks()
  for (const tab of opened.splice(0)) tab.close()
  await Dexie.delete(NAME)
})

describe("the update of an account that holds removed dates", () => {
  it("moves them whole to their table, and touches nothing else", async () => {
    const before = await openBefore()
    await putOlder(before, ROWS)
    before.close()
    const tab = await open()
    expect(byKey(await readAll(tab))).toEqual(UPDATED)
    tab.close()
    expect(byKey(await readAll(await open()))).toEqual(UPDATED)
  })

  it("does it all at the next visit when it was interrupted", async () => {
    const before = await openBefore()
    await putOlder(before, ROWS)
    before.close()
    const put = Reflect.get(IDBObjectStore.prototype, "put")
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
      this: IDBObjectStore,
      ...args
    ) {
      const request = put.apply(this, args)
      if (this.name === "dateMark") this.transaction.abort()
      return request
    })
    await expect(open()).rejects.toBeTruthy()
    vi.restoreAllMocks()
    const untouched = await openBefore()
    expect(untouched.version).toBe(10)
    untouched.close()
    expect(byKey(await readAll(await open()))).toEqual(UPDATED)
  })

  it("keeps the last edit of a tab with the older code, which then stops", async () => {
    const before = await openBefore()
    before.onversionchange = () => before.close()
    const { queue, ...others } = ROWS
    await putOlder(before, others)
    const last = putOlder(before, { queue })
    const tab = await open()
    await last
    expect(() => before.transaction("queue", "readwrite")).toThrow()
    expect(byKey(await readAll(tab))).toEqual(UPDATED)
    // The way back: an older website cannot open it, so it changes nothing.
    await expect(openBefore()).rejects.toBeTruthy()
  })
})
