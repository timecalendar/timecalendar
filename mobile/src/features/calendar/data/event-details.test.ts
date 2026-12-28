// Prove the rich mappers + the reactive useEventDetails read (D3 / D9). The mappers
// are pure (no db) so they are tested directly; useEventDetails runs against a
// mocked @/db seam (the query-builder posture from user-calendars/repository.test.ts)
// — real expo-sqlite has no off-device JS, so we assert the row→domain mapping and
// the loading/not-found resolution, not a real round-trip. Spy names are
// `mock`-prefixed so the hoisted jest.mock factory may reference them.

import { renderHook } from "@testing-library/react-native"

import { rowToEventDetails, useEventDetails } from "./event-details"

// useEventDetails runs TWO live queries (ADR 024) — calendar_events (synced) then
// personal_events (personal). db.select().from(table) tags the built query with the
// table's __token; useLiveQuery returns the per-table stubbed result.
type MockLive = { data: unknown[]; updatedAt: Date | undefined; error?: Error }
let mockSyncedLive: MockLive = { data: [], updatedAt: undefined }
let mockPersonalLive: MockLive = { data: [], updatedAt: undefined }
// The where clause each table's query was built with, for the uid lookup.
const mockWhere: Record<string, unknown> = {}

jest.mock("@/db", () => {
  const makeBuilder = (): Record<string, unknown> => {
    const builder: Record<string, unknown> = {
      from: (t: { __token?: string }) => {
        builder.__token = t?.__token ?? "calendarEvents"
        return builder
      },
      where: (clause: unknown) => {
        mockWhere[builder.__token as string] = clause
        return builder
      },
    }
    return builder
  }
  return {
    db: { select: () => makeBuilder() },
    calendarEvents: {
      uid: "calendarEvents.uid",
      title: "calendarEvents.title",
      __token: "calendarEvents",
    },
    personalEvents: { uid: "personalEvents.uid", __token: "personalEvents" },
    dateMarks: { __token: "dateMarks" },
    inArray: (col: string) => ({ op: "inArray", col }),
    isNotNull: () => null,
    eq: jest.fn((col, val) => ({ op: "eq", col, val })),
    and: jest.fn((...terms) => ({ op: "and", terms })),
    or: jest.fn((...terms) => ({ op: "or", terms })),
    sql: jest.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      op: "sql",
      text: strings.join("?"),
      values,
    })),
    useLiveQuery: (query: { __token?: string }) =>
      query.__token === "dateMarks"
        ? { data: [], updatedAt: new Date(0) }
        : query.__token === "personalEvents"
          ? mockPersonalLive
          : mockSyncedLive,
    // The row→domain mappers now live on the @/db seam — supply the real impls.
    ...jest.requireActual<object>("@/db/mappers"),
    trimmedId: (column: string) => `trimmed ${column}`,
    eventOfPartOf: (column: string) => `event of ${column}`,
  }
})

// A canonical stored row (the verbatim calendar_events shape).
function row(overrides: Record<string, unknown> = {}) {
  return {
    uid: "ev-1",
    title: "Algorithms",
    color: "#1E88E5",
    groupColor: "#0D47A1",
    startsAt: "2026-06-16T07:00:00.000Z",
    endsAt: "2026-06-16T08:30:00.000Z",
    exportedAt: "2026-06-15T22:00:00.000Z",
    location: "Room A1",
    description: "Lecture",
    allDay: false,
    teachers: JSON.stringify(["Dr. Turing", "Dr. Lovelace"]),
    tags: JSON.stringify([{ name: "CM", color: "#FF0000", icon: "book" }]),
    fields: JSON.stringify({ canceled: true }),
    type: "cm",
    userCalendarId: "cal-1",
    ...overrides,
  }
}

describe("rowToEventDetails", () => {
  it("keeps groupColor, type, exportedAt and the full tags the lossy domain drops", () => {
    const event = rowToEventDetails(row())
    expect(event.groupColor).toBe("#0D47A1")
    expect(event.type).toBe("cm")
    expect(event.exportedAt).toEqual(new Date("2026-06-15T22:00:00.000Z"))
    expect(event.tags).toEqual([{ name: "CM", color: "#FF0000", icon: "book" }])
    expect(event.teachers).toEqual(["Dr. Turing", "Dr. Lovelace"])
  })

  it("maps ISO TEXT timestamps to Date", () => {
    const event = rowToEventDetails(row())
    expect(event.startsAt).toEqual(new Date("2026-06-16T07:00:00.000Z"))
    expect(event.endsAt).toEqual(new Date("2026-06-16T08:30:00.000Z"))
  })

  it("converts null location/description to undefined", () => {
    const event = rowToEventDetails(row({ location: null, description: null }))
    expect(event.location).toBeUndefined()
    expect(event.description).toBeUndefined()
  })

  it("derives canceled from fields.canceled", () => {
    expect(rowToEventDetails(row()).canceled).toBe(true)
    expect(
      rowToEventDetails(row({ fields: JSON.stringify({}) })).canceled,
    ).toBe(false)
    expect(rowToEventDetails(row({ fields: null })).canceled).toBe(false)
  })

  it("degrades corrupt tags/teachers JSON to [] without throwing", () => {
    const event = rowToEventDetails(
      row({ tags: "not json", teachers: '{"not":"an array"}' }),
    )
    expect(event.tags).toEqual([])
    expect(event.teachers).toEqual([])
  })

  it("keeps only normalized optional siblings", () => {
    const event = rowToEventDetails(
      row({
        title: " ",
        location: 42,
        description: " Notes ",
        teachers: JSON.stringify([" Ada ", 7, " "]),
        tags: JSON.stringify([
          { name: " CM ", color: "#ff0000", icon: " book " },
          { name: "bad", color: "red", icon: "book" },
          { name: 5, color: "#00FF00", icon: "book" },
        ]),
      }),
    )
    expect(event).toMatchObject({
      title: undefined,
      location: undefined,
      description: "Notes",
      teachers: ["Ada"],
      tags: [{ name: "CM", color: "#FF0000", icon: "book" }],
    })
  })

  it("degrades corrupt fields JSON to a false canceled without throwing", () => {
    const event = rowToEventDetails(row({ fields: "}{ broken" }))
    expect(event.canceled).toBe(false)
  })

  it("falls back to a safe type for an unknown verbatim value", () => {
    expect(rowToEventDetails(row({ type: "future-kind" })).type).toBe("class")
  })

  it("threads the allDay flag through (the details screen drops the time for it)", () => {
    expect(rowToEventDetails(row()).allDay).toBe(false)
    expect(rowToEventDetails(row({ allDay: true })).allDay).toBe(true)
  })
})

// A personal_events row (no sync-only columns — the personal branch fills defaults).
function personalRow(overrides: Record<string, unknown> = {}) {
  return {
    uid: "pers-1",
    title: "Dentist",
    color: "#E91E63",
    startsAt: "2026-06-16T07:00:00.000Z",
    endsAt: "2026-06-16T08:30:00.000Z",
    exportedAt: "2026-06-15T22:00:00.000Z",
    location: null,
    description: null,
    ...overrides,
  }
}

describe("useEventDetails", () => {
  beforeEach(() => {
    mockSyncedLive = { data: [], updatedAt: undefined }
    mockPersonalLive = { data: [], updatedAt: undefined }
  })

  it("resolves the synced rich event for a present uid", async () => {
    mockSyncedLive = { data: [row()], updatedAt: new Date() }
    mockPersonalLive = { data: [], updatedAt: new Date() }
    const { result } = await renderHook(() => useEventDetails("ev-1"))
    expect(result.current.loading).toBe(false)
    expect(result.current.event?.kind).toBe("synced")
    expect(result.current.event?.groupColor).toBe("#0D47A1")
  })

  it("resolves a personal event when only the personal_events row is present", async () => {
    mockSyncedLive = { data: [], updatedAt: new Date() }
    mockPersonalLive = { data: [personalRow()], updatedAt: new Date() }
    const { result } = await renderHook(() => useEventDetails("pers-1"))
    expect(result.current.loading).toBe(false)
    expect(result.current.event?.kind).toBe("personal")
    expect(result.current.event?.title).toBe("Dentist")
  })

  it("reports loading until BOTH live queries first resolve", async () => {
    mockSyncedLive = { data: [], updatedAt: new Date() }
    mockPersonalLive = { data: [], updatedAt: undefined }
    const { result } = await renderHook(() => useEventDetails("ev-1"))
    expect(result.current.loading).toBe(true)
    expect(result.current.event).toBeNull()
  })

  it("surfaces not-found (both resolved, no row) distinctly from loading", async () => {
    mockSyncedLive = { data: [], updatedAt: new Date() }
    mockPersonalLive = { data: [], updatedAt: new Date() }
    const { result } = await renderHook(() => useEventDetails("missing"))
    expect(result.current.loading).toBe(false)
    expect(result.current.event).toBeNull()
  })

  it("ends the loading window as not-found when a live read fails", async () => {
    mockSyncedLive = { data: [], updatedAt: new Date() }
    mockPersonalLive = {
      data: [],
      updatedAt: undefined,
      error: new Error("SQLITE_IOERR"),
    }
    const { result } = await renderHook(() => useEventDetails("ev-1"))
    expect(result.current.loading).toBe(false)
    expect(result.current.event).toBeNull()
  })

  it("still renders the synced row when only the personal read fails", async () => {
    mockSyncedLive = { data: [row()], updatedAt: new Date() }
    mockPersonalLive = {
      data: [],
      updatedAt: undefined,
      error: new Error("SQLITE_IOERR"),
    }
    const { result } = await renderHook(() => useEventDetails("ev-1"))
    expect(result.current.loading).toBe(false)
    expect(result.current.event?.kind).toBe("synced")
  })

  it("finds a legacy whitespace-padded personal row by its trimmed uid", async () => {
    mockSyncedLive = { data: [], updatedAt: new Date() }
    mockPersonalLive = {
      data: [personalRow({ uid: "  pers-1\t" })],
      updatedAt: new Date(),
    }
    const { result } = await renderHook(() => useEventDetails("pers-1"))
    expect(result.current.event?.kind).toBe("personal")
    expect(result.current.event?.title).toBe("Dentist")
    // Routed onward under the trimmed uid, like every other surface.
    expect(result.current.event?.id).toBe("pers-1")
    // The personal lookup matches the exact uid OR the trimmed stored one,
    // and takes the series too, and the events that changed dates name.
    expect(mockWhere.personalEvents).toEqual({
      op: "or",
      terms: [
        { op: "eq", col: "personalEvents.uid", val: "pers-1" },
        { op: "eq", col: "trimmed personalEvents.uid", val: "pers-1" },
        expect.objectContaining({ op: "or" }),
        { op: "inArray", col: "trimmed personalEvents.uid" },
      ],
    })
  })

  it("prefers the exact personal row over a padded duplicate", async () => {
    mockSyncedLive = { data: [], updatedAt: new Date() }
    mockPersonalLive = {
      data: [
        personalRow({ uid: " pers-1 ", title: "Old" }),
        personalRow({ uid: "pers-1", title: "Current" }),
      ],
      updatedAt: new Date(),
    }
    const { result } = await renderHook(() => useEventDetails("pers-1"))
    expect(result.current.event?.title).toBe("Current")
  })

  it("resolves not-found (never loading) for a missing uid", async () => {
    const { result } = await renderHook(() => useEventDetails(undefined))
    expect(result.current.loading).toBe(false)
    expect(result.current.event).toBeNull()
  })
})
