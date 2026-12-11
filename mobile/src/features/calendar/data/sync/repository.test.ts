// Prove the repository against the @/db seam, mocked: real expo-sqlite has no
// off-device JS, so we assert the SYNCHRONOUS-TRANSACTIONAL drop+replace
// (replaceAll deletes-then-inserts with `.run()` executors INSIDE one non-async
// db.transaction callback) rather than a real round-trip. The non-async callback
// is load-bearing: the expo driver runs `begin → callback → commit` without
// awaiting, so an async callback would let only the first statement commit (D3) —
// the test asserts the callback is a plain (non-async) function. The shared
// createFakeDb fake overrides the seam with a stateful, spy-instrumented builder
// whose `tx` IS the same instrumented db, so the tx-scoped delete/insert/values
// record to the shared spies. The fake instance is `mock`-prefixed so the hoisted
// jest.mock factory may reference it.

import { createFakeDb } from "@/test-support/fake-db"

// Type-only reference to the seam — a `typeof import(...)` never emits a runtime
// require, so it can't trigger the hoisted jest.mock factory before `mockFake` is
// assigned (a top-level value `import … from "@/db"` would). The runtime table
// token + SUT come from below, after `mockFake` is assigned.
type CalendarEventInsert =
  (typeof import("@/db"))["calendarEvents"]["$inferInsert"]

const mockFake = createFakeDb({
  tables: {
    calendarEvents: { columns: ["uid"], pk: "uid" },
    userCalendars: { columns: ["id", "name"], pk: "id" },
  },
})

jest.mock("@/db", () => mockFake.module)

// require() the SUT lazily (not a top-level import) so the eager `@/db` value
// import inside repository.ts can't fire the hoisted factory before `mockFake` is
// assigned. The table token comes from the mocked module.
const { calendarEvents } = mockFake.module as { calendarEvents: unknown }
const { commitSync, replaceAll } =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./repository") as typeof import("./repository")

// replaceAll takes verbatim INSERT rows now (dtoToRow's output), not domain events.
function row(
  overrides: Partial<CalendarEventInsert> = {},
): CalendarEventInsert {
  return {
    uid: "ev-1",
    title: "Algorithms",
    color: "#1E88E5",
    groupColor: "#0D47A1",
    startsAt: "2026-06-16T09:00:00.000Z",
    endsAt: "2026-06-16T10:30:00.000Z",
    exportedAt: "2026-06-15T08:00:00.000Z",
    location: "Room A1",
    description: null,
    allDay: false,
    teachers: "[]",
    tags: "[]",
    fields: null,
    type: "cm",
    userCalendarId: "cal-1",
    ...overrides,
  }
}

beforeEach(() => {
  mockFake.reset()
})

describe("calendar-sync repository", () => {
  it("replaceAll deletes-then-inserts inside a single synchronous transaction", async () => {
    await replaceAll([row(), row({ uid: "ev-2" })])

    expect(mockFake.spies.transaction).toHaveBeenCalledTimes(1)
    // The callback MUST be synchronous (non-async): the expo driver never awaits,
    // so an async callback would break atomicity (D3).
    const txCallback = mockFake.spies.transaction.mock
      .calls[0]?.[0] as () => void
    expect(txCallback.constructor.name).toBe("Function")
    expect(mockFake.spies.delete).toHaveBeenCalledWith(calendarEvents)
    expect(mockFake.spies.insert).toHaveBeenCalledWith(calendarEvents)
    // Every statement runs INSIDE the transaction: the transaction is entered
    // before the drop, and the drop precedes the bulk insert.
    expect(mockFake.spies.transaction.mock.invocationCallOrder[0]).toBeLessThan(
      mockFake.spies.delete.mock.invocationCallOrder[0] ?? Infinity,
    )
    expect(mockFake.spies.delete.mock.invocationCallOrder[0]).toBeLessThan(
      mockFake.spies.insert.mock.invocationCallOrder[0] ?? Infinity,
    )
    const inserted = mockFake.spies.values.mock.calls[0]?.[0] as unknown[]
    expect(inserted).toHaveLength(2)
  })

  it("replaceAll with no events still clears the table in a transaction", async () => {
    await replaceAll([])
    expect(mockFake.spies.transaction).toHaveBeenCalledTimes(1)
    expect(mockFake.spies.delete).toHaveBeenCalledWith(calendarEvents)
    // A WHERE-less DELETE would truncate past SQLite's update hook.
    expect(mockFake.spies.where).toHaveBeenCalledWith({ op: "alwaysTrue" })
    expect(mockFake.spies.insert).not.toHaveBeenCalled()
  })

  it("replaceAll chunks a large set across multiple inserts in one transaction", async () => {
    const many = Array.from({ length: 120 }, (_, i) => row({ uid: `ev-${i}` }))
    await replaceAll(many)
    expect(mockFake.spies.transaction).toHaveBeenCalledTimes(1)
    // 120 rows / 50-row chunks = 3 inserts.
    expect(mockFake.spies.insert).toHaveBeenCalledTimes(3)
  })

  it("replaceAll keeps one row per uid when two calendars share an iCal UID", async () => {
    // Two student groups sharing one lecture / a public holiday carry the SAME
    // uid. The PK would reject the batch (SQLITE_CONSTRAINT_PRIMARYKEY) and lose
    // the whole sync; the first occurrence wins, deterministically.
    await replaceAll([
      row({ uid: "holiday", userCalendarId: "cal-1", title: "first" }),
      row({ uid: "ev-2", userCalendarId: "cal-2" }),
      row({ uid: "holiday", userCalendarId: "cal-2", title: "second" }),
    ])
    const inserted = mockFake.spies.values.mock.calls[0]?.[0] as {
      uid: string
      title: string
    }[]
    expect(inserted.map((r) => [r.uid, r.title])).toEqual([
      ["holiday", "first"],
      ["ev-2", "Algorithms"],
    ])
  })

  it("replaceAll dedupes on the trimmed uid and drops a blank one", async () => {
    await replaceAll([
      row({ uid: "holiday", title: "first" }),
      row({ uid: " holiday ", title: "padded" }),
      row({ uid: " ev-2 ", title: "trimmed" }),
      row({ uid: "   ", title: "blank" }),
    ])
    const inserted = mockFake.spies.values.mock.calls[0]?.[0] as {
      uid: string
      title: string
    }[]
    expect(inserted.map((r) => [r.uid, r.title])).toEqual([
      ["holiday", "first"],
      ["ev-2", "trimmed"],
    ])
  })

  it("dedupes a duplicate uid that lands in a LATER insert chunk", async () => {
    const many = Array.from({ length: 60 }, (_, i) => row({ uid: `ev-${i}` }))
    await replaceAll([...many, row({ uid: "ev-0", userCalendarId: "cal-2" })])
    const inserted = mockFake.spies.values.mock.calls.flatMap(
      (call) => call[0] as { uid: string }[],
    )
    expect(inserted).toHaveLength(60)
    expect(new Set(inserted.map((r) => r.uid)).size).toBe(60)
  })

  describe("commitSync", () => {
    it("writes only rows of calendars still present, re-read inside the transaction", async () => {
      mockFake.seed("userCalendars", [{ id: "cal-1", name: "L3" }])
      const result = await commitSync([
        row({ uid: "kept", userCalendarId: "cal-1" }),
        row({ uid: "orphan", userCalendarId: "cal-removed" }),
      ])

      expect(result).toEqual({ written: 1 })
      expect(mockFake.spies.transaction).toHaveBeenCalledTimes(1)
      const txCallback = mockFake.spies.transaction.mock
        .calls[0]?.[0] as () => void
      expect(txCallback.constructor.name).toBe("Function")
      // The calendar read happens inside the transaction, before the drop.
      expect(mockFake.spies.select.mock.invocationCallOrder[0]).toBeGreaterThan(
        mockFake.spies.transaction.mock.invocationCallOrder[0]!,
      )
      expect(mockFake.spies.select.mock.invocationCallOrder[0]).toBeLessThan(
        mockFake.spies.delete.mock.invocationCallOrder[0]!,
      )
      const inserted = mockFake.spies.values.mock.calls[0]?.[0] as {
        uid: string
      }[]
      expect(inserted.map((r) => r.uid)).toEqual(["kept"])
    })

    it("empties the table when the last calendar was removed mid-request", async () => {
      const result = await commitSync([row({ userCalendarId: "cal-1" })])
      expect(result).toEqual({ written: 0 })
      expect(mockFake.spies.delete).toHaveBeenCalledWith(calendarEvents)
      expect(mockFake.spies.insert).not.toHaveBeenCalled()
    })

    it("dedupes shared uids across calendars", async () => {
      mockFake.seed("userCalendars", [
        { id: "cal-1", name: "A" },
        { id: "cal-2", name: "B" },
      ])
      const result = await commitSync([
        row({ uid: "shared", userCalendarId: "cal-1" }),
        row({ uid: "shared", userCalendarId: "cal-2" }),
      ])
      expect(result).toEqual({ written: 1 })
    })
  })
})
