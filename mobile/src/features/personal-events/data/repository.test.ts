// Prove each repository function against the @/db seam, mocked (D8): real
// expo-sqlite has no off-device JS, so we assert the Drizzle query SHAPE and the
// row→domain mapping rather than a real round-trip (that is on-device — the
// Maestro launch runs the real CREATE TABLE). The shared createFakeDb fake
// overrides the seam with a stateful, spy-instrumented query builder; the tests
// read its `spies` for the shape assertions and `seed()` for the read rows. The
// fake instance is `mock`-prefixed so the hoisted jest.mock factory may reference it.

import { createFakeDb } from "@/test-support/fake-db"

import type { PersonalEvent } from "./types"

const mockFake = createFakeDb({
  tables: {
    personalEvents: { columns: ["uid"], pk: "uid" },
    checklistItems: { columns: ["uuid", "eventUid"], pk: "uuid" },
  },
})

// The row↔domain mappers now live on the @/db seam — the fake stubs the query
// surface, so spread the real mapper impls back in (they are pure; stubbing them
// would destroy the no-behavior-change oracle).
jest.mock("@/db", () => ({
  ...mockFake.module,
  ...jest.requireActual<object>("@/db/mappers"),
}))

// require() the SUT lazily (not a top-level import) so the eager `@/db` value
// import inside repository.ts can't fire the hoisted jest.mock factory before
// `mockFake` is assigned. The table token comes from the mocked module.
const { personalEvents, checklistItems, db } = mockFake.module as unknown as {
  personalEvents: { uid: string }
  checklistItems: { eventUid: string }
  db: { select: () => { from: (table: unknown) => Promise<unknown[]> } }
}
const { findAll, getById, remove, upsert } =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./repository") as typeof import("./repository")
// Required lazily (not a top-level value import) for the same reason as the SUT:
// `./types`' `@/db` mapper imports would otherwise fire the mock factory before
// `mockFake` is assigned.
const { eventToRow } =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./types") as typeof import("./types")

const event: PersonalEvent = {
  uid: "uid-1",
  title: "Lecture",
  color: "#E91E63",
  startsAt: new Date("2026-06-14T09:00:00.000Z"),
  endsAt: new Date("2026-06-14T10:30:00.000Z"),
  exportedAt: new Date("2026-06-14T08:00:00.000Z"),
  location: "Room 12",
  description: undefined,
}

beforeEach(() => {
  mockFake.reset()
})

describe("personal-events repository", () => {
  it("findAll selects all rows and maps them to domain", async () => {
    mockFake.seed("personalEvents", [eventToRow(event)])
    const result = await findAll()
    expect(mockFake.spies.select).toHaveBeenCalled()
    expect(mockFake.spies.from).toHaveBeenCalledWith(personalEvents)
    expect(result).toHaveLength(1)
    expect(result[0]?.uid).toBe("uid-1")
    expect(result[0]?.startsAt).toBeInstanceOf(Date)
  })

  it("getById selects by uid and maps the row, or returns undefined", async () => {
    mockFake.seed("personalEvents", [eventToRow(event)])
    const found = await getById("uid-1")
    expect(mockFake.spies.eq).toHaveBeenCalledWith(personalEvents.uid, "uid-1")
    expect(mockFake.spies.where).toHaveBeenCalled()
    expect(found?.uid).toBe("uid-1")

    expect(await getById("missing")).toBeUndefined()
  })

  it("upsert inserts with onConflictDoUpdate by uid using the mapped row", async () => {
    await upsert(event)
    expect(mockFake.spies.insert).toHaveBeenCalledWith(personalEvents)
    expect(mockFake.spies.values).toHaveBeenCalledWith(eventToRow(event))
    // Pin concrete literal fields so the assertion cannot pass on a wrong/stubbed
    // mapper (the `eventToRow(event)` match alone is tautological); prove the row
    // carries the uid verbatim and the Date→ISO conversion actually happened.
    expect(mockFake.spies.values).toHaveBeenCalledWith(
      expect.objectContaining({
        uid: "uid-1",
        startsAt: "2026-06-14T09:00:00.000Z",
      }),
    )
    expect(mockFake.spies.onConflictDoUpdate).toHaveBeenCalledWith({
      target: personalEvents.uid,
      set: eventToRow(event),
    })
  })

  it("getById trims the lookup uid and still finds a legacy padded row", async () => {
    mockFake.seed("personalEvents", [eventToRow({ ...event, uid: " legacy " })])
    expect((await getById("legacy"))?.title).toBe("Lecture")
    expect((await getById(" legacy "))?.title).toBe("Lecture")
    expect(await getById("   ")).toBeUndefined()
  })

  it("upsert stores a trimmed uid and replaces a legacy padded row", async () => {
    mockFake.seed("personalEvents", [eventToRow({ ...event, uid: " uid-1 " })])
    await upsert({ ...event, uid: " uid-1 ", title: "Edited" })
    const rows = (await db.select().from(personalEvents)) as {
      uid: string
      title: string
    }[]
    expect(rows.map((r) => [r.uid, r.title])).toEqual([["uid-1", "Edited"]])
    expect(mockFake.spies.transaction).toHaveBeenCalledTimes(1)
  })

  it("upsert rejects a blank uid", async () => {
    await expect(upsert({ ...event, uid: "  " })).rejects.toThrow(TypeError)
    expect(mockFake.spies.insert).not.toHaveBeenCalled()
  })

  it("remove deletes the event and purges only its checklist items", async () => {
    mockFake.seed("personalEvents", [eventToRow(event)])
    mockFake.seed("checklistItems", [
      { uuid: "item-1", eventUid: "uid-1" },
      { uuid: "item-2", eventUid: "uid-1" },
      { uuid: "item-other", eventUid: "uid-2" },
    ])
    await remove("uid-1")
    expect(mockFake.spies.transaction).toHaveBeenCalledTimes(1)
    // Matched on the trimmed owner column, so legacy padding is purged too.
    expect(mockFake.spies.eq).toHaveBeenCalledWith("trim(eventUid)", "uid-1")
    expect(await findAll()).toEqual([])
    expect(await db.select().from(checklistItems)).toEqual([
      { uuid: "item-other", eventUid: "uid-2" },
    ])
  })

  it("remove purges a legacy padded event and its checklist items by trimmed uid", async () => {
    mockFake.seed("personalEvents", [
      eventToRow({ ...event, uid: " uid-1 " }),
      eventToRow({ ...event, uid: "uid-2" }),
    ])
    mockFake.seed("checklistItems", [
      { uuid: "item-padded", eventUid: " uid-1 " },
      { uuid: "item-trimmed", eventUid: "uid-1" },
      { uuid: "item-other", eventUid: "uid-2" },
    ])
    await remove("uid-1")
    expect(mockFake.spies.transaction).toHaveBeenCalledTimes(1)
    expect((await findAll()).map((e) => e.uid)).toEqual(["uid-2"])
    expect(await db.select().from(checklistItems)).toEqual([
      { uuid: "item-other", eventUid: "uid-2" },
    ])
  })

  it("remove ignores a blank uid", async () => {
    mockFake.seed("personalEvents", [eventToRow(event)])
    await remove("   ")
    expect(mockFake.spies.transaction).not.toHaveBeenCalled()
    expect(await findAll()).toHaveLength(1)
  })

  it("upsert migrates a legacy padded event's checklist items to the trimmed uid", async () => {
    mockFake.seed("personalEvents", [eventToRow({ ...event, uid: " uid-1 " })])
    mockFake.seed("checklistItems", [
      { uuid: "item-1", eventUid: " uid-1 " },
      { uuid: "item-other", eventUid: "uid-2" },
    ])
    await upsert({ ...event, uid: " uid-1 ", title: "Edited" })
    expect(mockFake.spies.transaction).toHaveBeenCalledTimes(1)
    expect(mockFake.spies.set).toHaveBeenCalledWith({ eventUid: "uid-1" })
    expect(await db.select().from(checklistItems)).toEqual([
      { uuid: "item-1", eventUid: "uid-1" },
      { uuid: "item-other", eventUid: "uid-2" },
    ])
  })

  it("remove purges padded checklist items of an event already stored trimmed", async () => {
    mockFake.seed("personalEvents", [eventToRow({ ...event, uid: "pers-1" })])
    mockFake.seed("checklistItems", [
      { uuid: "item-padded", eventUid: "  pers-1  " },
      { uuid: "item-trimmed", eventUid: "pers-1" },
      { uuid: "item-other", eventUid: "pers-2" },
    ])
    await remove("pers-1")
    expect(mockFake.spies.transaction).toHaveBeenCalledTimes(1)
    expect(await findAll()).toEqual([])
    expect(await db.select().from(checklistItems)).toEqual([
      { uuid: "item-other", eventUid: "pers-2" },
    ])
  })

  it("upsert re-keys padded checklist items of an event already stored trimmed", async () => {
    mockFake.seed("personalEvents", [eventToRow({ ...event, uid: "pers-1" })])
    mockFake.seed("checklistItems", [
      { uuid: "item-padded", eventUid: "  pers-1  " },
      { uuid: "item-trimmed", eventUid: "pers-1" },
      { uuid: "item-other", eventUid: "pers-2" },
    ])
    await upsert({ ...event, uid: "pers-1", title: "Edited" })
    expect(mockFake.spies.transaction).toHaveBeenCalledTimes(1)
    expect(mockFake.spies.set).toHaveBeenCalledWith({ eventUid: "pers-1" })
    expect(await db.select().from(checklistItems)).toEqual([
      { uuid: "item-padded", eventUid: "pers-1" },
      { uuid: "item-trimmed", eventUid: "pers-1" },
      { uuid: "item-other", eventUid: "pers-2" },
    ])
    expect((await findAll()).map((saved) => [saved.uid, saved.title])).toEqual([
      ["pers-1", "Edited"],
    ])
  })

  it("upsert re-keys checklist items padded differently from a padded event", async () => {
    mockFake.seed("personalEvents", [eventToRow({ ...event, uid: " pers-1 " })])
    mockFake.seed("checklistItems", [
      { uuid: "item-padded", eventUid: "  pers-1  " },
    ])
    await upsert({ ...event, uid: " pers-1 " })
    expect(await db.select().from(checklistItems)).toEqual([
      { uuid: "item-padded", eventUid: "pers-1" },
    ])
    expect((await findAll()).map((saved) => saved.uid)).toEqual(["pers-1"])
  })

  it("upsert skips the transaction when nothing needs re-keying", async () => {
    mockFake.seed("checklistItems", [{ uuid: "item-1", eventUid: "uid-1" }])
    await upsert(event)
    expect(mockFake.spies.transaction).not.toHaveBeenCalled()
  })
})
