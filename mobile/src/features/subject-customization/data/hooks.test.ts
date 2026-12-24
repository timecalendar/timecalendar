import { act, renderHook } from "@testing-library/react-native"

import { recordUnknownError } from "@/firebase"

import {
  useDistinctSubjects,
  useEventSubject,
  useSubjectActions,
  useSubjectOverrideMap,
  useSubjectOverrideSnapshot,
} from "./hooks"
import {
  deleteSubjectOverride,
  resetAllSubjectOverrides,
  saveSubjectOverride,
} from "./repository"
import type { SubjectOverrideRow } from "./types"

// The hooks are thin joins over two live reads; the seam's useLiveQuery is
// mocked to serve each table's rows (the SQL itself is proven against real
// SQLite in repository.sqlite.test.ts), and the repository writes are mocked
// so a throwing write is controllable.

let mockRows: Record<string, unknown[]> = {}
// Per-table readiness and errors, so the two reads can resolve out of order.
let mockReady: Record<string, boolean> = {}
let mockErrors: Record<string, Error | undefined> = {}

jest.mock("@/db", () => {
  const select = () => ({
    from: (table: { name: string }) => {
      const query = {
        table: table.name,
        where: () => query,
        groupBy: () => query,
      }
      return query
    },
  })
  return {
    db: { select },
    calendarEvents: {
      name: "calendar_events",
      uid: "uid",
      title: "title",
      color: "color",
    },
    subjectOverrides: { name: "subject_overrides" },
    eq: jest.fn(),
    sql: jest.fn(),
    useLiveQuery: (query: { table: string }) => ({
      data: mockRows[query.table] ?? [],
      updatedAt: mockReady[query.table] === false ? undefined : new Date(),
      error: mockErrors[query.table],
    }),
    dateToIso: (date: Date) => date.toISOString(),
  }
})

jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
jest.mock("./repository", () => ({
  saveSubjectOverride: jest.fn(() => Promise.resolve()),
  deleteSubjectOverride: jest.fn(() => Promise.resolve()),
  resetAllSubjectOverrides: jest.fn(() => Promise.resolve()),
  subjectOccurrencesQuery: () => ({ table: "calendar_events" }),
}))

const overrideRow: SubjectOverrideRow = {
  normalizedKey: "inf3042",
  rawTitle: "INF3042",
  customTitle: "Algorithmique",
  customColor: "#1565C0",
  emoji: "💻",
  note: "Salle 12",
  updatedAt: "2026-12-11T08:00:00.000Z",
}

beforeEach(() => {
  mockReady = {}
  mockErrors = {}
  mockRows = { subject_overrides: [overrideRow], calendar_events: [] }
  jest.clearAllMocks()
})

describe("reads", () => {
  it("keys the overrides by normalized title", async () => {
    const { result } = await renderHook(() => useSubjectOverrideMap())
    expect(result.current.get("inf3042")?.customTitle).toBe("Algorithmique")
  })

  it("merges the synced subjects with the overrides", async () => {
    mockRows.calendar_events = [
      { title: "MAT101", color: "#111111", occurrences: 2 },
      { title: "INF3042", color: "#222222", occurrences: 3 },
    ]
    const { result } = await renderHook(() => useDistinctSubjects())
    expect(result.current.loaded).toBe(true)
    expect(
      result.current.subjects.map((s) => [s.key, s.title, s.customized]),
    ).toEqual([
      ["inf3042", "Algorithmique", true],
      ["mat101", "MAT101", false],
    ])
  })

  it("reports not loaded until the first read resolves", async () => {
    mockReady = { calendar_events: false, subject_overrides: false }
    const { result } = await renderHook(() => useDistinctSubjects())
    expect(result.current.loaded).toBe(false)
  })

  // The cold-open race: an editor mounted from the events alone would start
  // from an empty form and a Save would erase the stored customization.
  it("stays not loaded when calendar_events resolves before subject_overrides", async () => {
    mockRows.calendar_events = [
      { title: "INF3042", color: "#222222", occurrences: 3 },
    ]
    mockRows.subject_overrides = []
    mockReady = { calendar_events: true, subject_overrides: false }
    const { result, rerender } = await renderHook(() => useDistinctSubjects())
    expect(result.current.loaded).toBe(false)

    mockRows.subject_overrides = [overrideRow]
    mockReady = { calendar_events: true, subject_overrides: true }
    await rerender({})
    expect(result.current.loaded).toBe(true)
    expect(result.current.subjects[0]?.override?.customTitle).toBe(
      "Algorithmique",
    )
  })

  it("surfaces a failed read instead of loading forever", async () => {
    const error = new Error("no such table")
    mockReady = { subject_overrides: false }
    mockErrors = { subject_overrides: error }
    const { result } = await renderHook(() => useDistinctSubjects())
    expect(result.current.loaded).toBe(false)
    expect(result.current.error).toBe(error)
  })

  it("reports the override snapshot with a signature", async () => {
    const { result } = await renderHook(() => useSubjectOverrideSnapshot())
    expect(result.current.ready).toBe(true)
    expect(result.current.map.has("inf3042")).toBe(true)
    expect(result.current.signature).toBe(
      `inf3042@${Date.parse("2026-12-11T08:00:00.000Z")}`,
    )
  })

  it("resolves the snapshot ready and empty when the overrides read failed", async () => {
    mockReady = { subject_overrides: false }
    mockErrors = { subject_overrides: new Error("no such table") }
    mockRows.subject_overrides = []
    const { result } = await renderHook(() => useSubjectOverrideSnapshot())
    expect(result.current.ready).toBe(true)
    expect(result.current.map.size).toBe(0)
    expect(result.current.signature).toBe("")
  })

  it("exposes the failed overrides read on the snapshot", async () => {
    const error = new Error("no such table")
    mockReady = { subject_overrides: false }
    mockErrors = { subject_overrides: error }
    const { result } = await renderHook(() => useSubjectOverrideSnapshot())
    expect(result.current.error).toBe(error)
  })

  it("reports no error on a loaded snapshot", async () => {
    const { result } = await renderHook(() => useSubjectOverrideSnapshot())
    expect(result.current.error).toBeUndefined()
  })

  it("holds the snapshot not ready while the overrides are loading", async () => {
    mockReady = { subject_overrides: false }
    const { result } = await renderHook(() => useSubjectOverrideSnapshot())
    expect(result.current.ready).toBe(false)
  })

  const feedRow = { title: "INF3042", color: "#222222" }

  it("applies the overrides to the event row the caller already loaded", async () => {
    const { result } = await renderHook(() => useEventSubject(feedRow))
    expect(result.current.ready).toBe(true)
    expect(result.current.subject).toMatchObject({
      title: "Algorithmique",
      color: "#1565C0",
      note: "Salle 12",
      isCustomized: true,
      originalTitle: "INF3042",
    })
  })

  // The cold-open flash guard: until the overrides resolve the screen must
  // hold its loading state rather than paint the feed title.
  it("is not ready while the overrides are loading, then resolves", async () => {
    mockReady = { subject_overrides: false }
    const { result, rerender } = await renderHook(() =>
      useEventSubject(feedRow),
    )
    expect(result.current).toEqual({ subject: undefined, ready: false })

    mockReady = {}
    await rerender({})
    expect(result.current.subject?.title).toBe("Algorithmique")
  })

  it("is ready with the feed subject when the overrides read failed", async () => {
    mockReady = { subject_overrides: false }
    mockErrors = { subject_overrides: new Error("no such table") }
    // A failed read serves no rows (the seam resets data on error).
    mockRows.subject_overrides = []
    const { result } = await renderHook(() => useEventSubject(feedRow))
    expect(result.current.ready).toBe(true)
    expect(result.current.subject).toMatchObject({
      title: "INF3042",
      color: "#222222",
      isCustomized: false,
    })
  })

  it("is ready and empty for a personal event or an untitled one", async () => {
    mockReady = { subject_overrides: false }
    expect(
      (await renderHook(() => useEventSubject(undefined))).result.current,
    ).toEqual({ subject: undefined, ready: true })
    mockReady = {}
    expect(
      (
        await renderHook(() =>
          useEventSubject({ title: "  ", color: "#222222" }),
        )
      ).result.current,
    ).toEqual({ subject: undefined, ready: true })
  })
})

describe("useSubjectActions", () => {
  it("runs each write and reports success", async () => {
    const { result } = await renderHook(() => useSubjectActions())
    await act(async () => {
      await expect(
        result.current.save({ key: "x", rawTitle: "X", note: "n" }),
      ).resolves.toBe(true)
      await expect(result.current.reset("x")).resolves.toBe(true)
      await expect(result.current.resetAll()).resolves.toBe(true)
    })
    expect(saveSubjectOverride).toHaveBeenCalledWith({
      key: "x",
      rawTitle: "X",
      note: "n",
    })
    expect(deleteSubjectOverride).toHaveBeenCalledWith("x")
    expect(resetAllSubjectOverrides).toHaveBeenCalled()
    expect(result.current.failed).toBe(false)
  })

  it("records a failed write and flips the failure flag", async () => {
    const error = new Error("disk full")
    ;(saveSubjectOverride as jest.Mock).mockRejectedValueOnce(error)
    const { result } = await renderHook(() => useSubjectActions())
    await act(async () => {
      await expect(
        result.current.save({ key: "x", rawTitle: "X", note: "n" }),
      ).resolves.toBe(false)
    })
    expect(recordUnknownError).toHaveBeenCalledWith(
      error,
      "subject-customization/save",
    )
    expect(result.current.failed).toBe(true)
  })
})
