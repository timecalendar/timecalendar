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
  saveSubjectOverride: jest.fn(() => Promise.resolve("saved")),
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

  it("resolves the effective subject of a synced event", async () => {
    mockRows.calendar_events = [{ title: "INF3042", color: "#222222" }]
    const { result } = await renderHook(() => useEventSubject("ev-1"))
    expect(result.current).toMatchObject({
      title: "Algorithmique",
      color: "#1565C0",
      note: "Salle 12",
      isCustomized: true,
    })
  })

  it("waits for the overrides before resolving an event's subject", async () => {
    mockRows.calendar_events = [{ title: "INF3042", color: "#222222" }]
    mockReady = { subject_overrides: false }
    const { result } = await renderHook(() => useEventSubject("ev-1"))
    expect(result.current).toBeUndefined()
  })

  it("is undefined for a personal event or an untitled one", async () => {
    mockRows.calendar_events = []
    expect(
      (await renderHook(() => useEventSubject("p-1"))).result.current,
    ).toBe(undefined)
    mockRows.calendar_events = [{ title: "  ", color: "#222222" }]
    expect(
      (await renderHook(() => useEventSubject("ev-2"))).result.current,
    ).toBe(undefined)
  })
})

describe("useSubjectActions", () => {
  it("runs each write and reports success", async () => {
    const { result } = await renderHook(() => useSubjectActions())
    await act(async () => {
      await expect(
        result.current.save({ rawTitle: "X", note: "n" }),
      ).resolves.toBe(true)
      await expect(result.current.reset("x")).resolves.toBe(true)
      await expect(result.current.resetAll()).resolves.toBe(true)
    })
    expect(saveSubjectOverride).toHaveBeenCalledWith({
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
      await expect(result.current.save({ rawTitle: "X" })).resolves.toBe(false)
    })
    expect(recordUnknownError).toHaveBeenCalledWith(
      error,
      "subject-customization/save",
    )
    expect(result.current.failed).toBe(true)
  })
})
