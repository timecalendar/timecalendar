import { renderHook } from "@testing-library/react-native"

import { useUserCalendarsSnapshot } from "@/features/calendar-sources/data"
import type { TasksSnapshot } from "@/features/event-checklists/data"
import { useHiddenEvents } from "@/features/hidden-events/data"
import {
  checklistRow,
  personalRow,
  subjectOverrides,
  syncedRow,
} from "@/test-support/search-fixtures"

import * as searchDocumentsModule from "./documents"
import { DEFAULT_SEARCH_FILTERS, searchDocuments } from "./engine"
import { useSearchIndex } from "./hooks"

const NOW = new Date("2026-12-14T08:00:00.000Z")

// Each table reads through the seam's live query; the mock answers per table.
const mockReads = new Map<unknown, { data: unknown[]; error?: Error }>()

jest.mock("@/features/class-marks/data", () =>
  jest.requireActual<object>("@/test-support/class-marks"),
)
jest.mock("@/db", () => ({
  dateToIso: (date: Date) => date.toISOString(),
  isoToDate: (iso: string) => new Date(iso),
  readJsonObject: (text: string) => JSON.parse(text) as Record<string, unknown>,
  calendarEvents: { name: "calendar_events" },
  personalEvents: { name: "personal_events" },
  dateMarks: { name: "date_marks" },
  db: {
    select: () => ({
      from: (table: unknown) => ({ table, where: () => ({ table }) }),
    }),
  },
  useLiveQuery: (query: { table: unknown }) => {
    const read = mockReads.get(query.table)
    return {
      data: read?.data ?? [],
      error: read?.error,
      updatedAt: read ? new Date(0) : undefined,
    }
  },
}))
type SearchTask = ReturnType<typeof checklistRow>
let mockTasks: Pick<TasksSnapshot, "ready" | "error"> & {
  byDate: Map<string, { item: SearchTask }[]>
}
jest.mock("@/features/event-checklists/data", () => ({
  useTasks: () => mockTasks,
}))
jest.mock("@/features/hidden-events/data", () => ({
  ...jest.requireActual("@/features/hidden-events/data"),
  useHiddenEvents: jest.fn(),
}))
jest.mock("@/features/calendar-sources/data", () => ({
  useUserCalendarsSnapshot: jest.fn(),
}))
// The real pure override wiring with a controllable subject_overrides read.
let mockSubjects: {
  map: ReturnType<typeof subjectOverrides>
  ready: boolean
  signature: string
  error?: Error | undefined
} = { map: new Map(), ready: true, signature: "" }
jest.mock("@/features/subject-customization/data", () => ({
  ...jest.requireActual("@/features/subject-customization/data"),
  useSubjectOverrideSnapshot: () => mockSubjects,
}))

const mockTables =
  jest.requireMock<
    Record<"calendarEvents" | "personalEvents" | "dateMarks", unknown>
  >("@/db")
const mockHidden = jest.mocked(useHiddenEvents)
const mockCalendars = jest.mocked(useUserCalendarsSnapshot)

beforeEach(() => {
  mockReads.clear()
  mockReads.set(mockTables.dateMarks, { data: [] })
  mockTasks = { byDate: new Map(), ready: true, error: undefined }
  mockSubjects = { map: new Map(), ready: true, signature: "" }
  mockHidden.mockReturnValue({ uidHiddenEvents: [], namedHiddenEvents: [] })
  mockCalendars.mockReturnValue({
    calendars: [
      { id: "cal-1", visible: true },
      { id: "cal-2", visible: false },
    ],
    ready: true,
    revision: "1",
  } as unknown as ReturnType<typeof useUserCalendarsSnapshot>)
})

describe("useSearchIndex", () => {
  it("is not ready until every table has been read", async () => {
    mockReads.set(mockTables.calendarEvents, { data: [] })
    const { result, rerender } = await renderHook(() => useSearchIndex(NOW))
    expect(result.current.ready).toBe(false)
    expect(result.current.documents).toEqual([])
    mockReads.set(mockTables.personalEvents, { data: [] })
    mockTasks = { ...mockTasks, ready: false }
    await rerender({})
    expect(result.current.ready).toBe(false)
  })

  it("builds documents from every source, honouring hidden events and calendar visibility", async () => {
    mockReads.set(mockTables.calendarEvents, {
      data: [
        syncedRow({ uid: "shown" }),
        syncedRow({ uid: "hidden" }),
        syncedRow({ uid: "off", userCalendarId: "cal-2" }),
      ],
    })
    mockReads.set(mockTables.personalEvents, { data: [personalRow()] })
    mockTasks.byDate.set("shown", [
      { item: checklistRow({ eventUid: "shown" }) },
    ])
    mockHidden.mockReturnValue({
      uidHiddenEvents: ["hidden"],
      namedHiddenEvents: [],
    })

    const { result } = await renderHook(() => useSearchIndex(NOW))

    expect(result.current.ready).toBe(true)
    expect(result.current.error).toBeUndefined()
    expect(result.current.documents.map((document) => document.uid)).toEqual([
      "shown",
      "personal-1",
    ])
    expect(result.current.documents[0]?.openTaskCount).toBe(1)
  })

  it("handles no visible calendar and surfaces a read error", async () => {
    const error = new Error("read failed")
    mockCalendars.mockReturnValue({
      calendars: [],
      ready: true,
      revision: "1",
    } as unknown as ReturnType<typeof useUserCalendarsSnapshot>)
    mockReads.set(mockTables.calendarEvents, {
      data: [syncedRow()],
      error,
    })
    mockReads.set(mockTables.personalEvents, { data: [] })

    const { result } = await renderHook(() => useSearchIndex(NOW))

    expect(result.current.documents).toEqual([])
    expect(result.current.error).toBe(error)
  })

  it("surfaces a failed user_calendars read as the index error", async () => {
    const error = new Error("busy")
    mockCalendars.mockReturnValue({
      calendars: [],
      ready: true,
      error,
      revision: "error",
    } as unknown as ReturnType<typeof useUserCalendarsSnapshot>)
    mockReads.set(mockTables.calendarEvents, { data: [syncedRow()] })
    mockReads.set(mockTables.personalEvents, { data: [] })

    const { result } = await renderHook(() => useSearchIndex(NOW))

    // Every synced event is filtered out (no visible calendar): the empty
    // index must not read as a clean "no results".
    expect(result.current.documents).toEqual([])
    expect(result.current.error).toBe(error)
  })

  it("surfaces a failed subject_overrides read as the index error", async () => {
    const error = new Error("no such table")
    mockReads.set(mockTables.calendarEvents, { data: [syncedRow()] })
    mockReads.set(mockTables.personalEvents, { data: [] })
    mockSubjects = { map: new Map(), ready: true, signature: "", error }

    const { result } = await renderHook(() => useSearchIndex(NOW))

    expect(result.current.ready).toBe(true)
    expect(result.current.error).toBe(error)
  })

  it("is not ready until the subject overrides are read", async () => {
    mockReads.set(mockTables.calendarEvents, { data: [syncedRow()] })
    mockReads.set(mockTables.personalEvents, { data: [] })
    mockSubjects = { map: new Map(), ready: false, signature: "" }

    const { result } = await renderHook(() => useSearchIndex(NOW))

    expect(result.current.ready).toBe(false)
  })

  it("applies a subject rename and reverts it as soon as it is deleted", async () => {
    mockReads.set(mockTables.calendarEvents, {
      data: [syncedRow({ title: "INF3042_GR2_TD_S1", color: "#112233" })],
    })
    mockReads.set(mockTables.personalEvents, { data: [] })
    mockSubjects = {
      map: subjectOverrides({
        rawTitle: "INF3042_GR2_TD_S1",
        customTitle: "Algorithmique",
        customColor: "#AA00FF",
      }),
      ready: true,
      signature: "inf3042_gr2_td_s1@0",
    }

    const { result, rerender } = await renderHook(() => useSearchIndex(NOW))
    expect(result.current.documents[0]).toMatchObject({
      title: "Algorithmique",
      color: "#AA00FF",
    })

    mockSubjects = { map: new Map(), ready: true, signature: "" }
    await rerender({})

    expect(result.current.documents[0]).toMatchObject({
      title: "INF3042_GR2_TD_S1",
      color: "#112233",
    })
  })

  it("does not rebuild documents on sub-minute clock updates with repeating personal events", async () => {
    const startOfCurrent = new Date("2026-12-14T16:30:00.000Z")
    const endOfCurrent = new Date("2026-12-14T18:00:00.000Z")
    mockReads.set(mockTables.calendarEvents, { data: [syncedRow()] })
    mockReads.set(mockTables.personalEvents, {
      data: [
        personalRow({
          uid: "weekly",
          title: "Basketball",
          startsAt: startOfCurrent.toISOString(),
          endsAt: endOfCurrent.toISOString(),
          repeat: JSON.stringify({
            from: "2026-12-14",
            shift: 0,
            every: 1,
            unit: "week",
            weekdays: null,
            until: null,
            zone: "Europe/Paris",
          }),
        }),
      ],
    })
    const spy = jest.spyOn(searchDocumentsModule, "buildSearchDocuments")
    try {
      const { result, rerender } = await renderHook(
        ({ at }: { at: Date }) => useSearchIndex(at),
        { initialProps: { at: NOW } },
      )
      expect(
        result.current.documents.find((doc) => doc.uid === "weekly"),
      ).toMatchObject({ day: "2026-12-14" })
      const callsAfterMount = spy.mock.calls.length
      for (let step = 1; step <= 5; step += 1) {
        await rerender({ at: new Date(NOW.getTime() + step * 150) })
      }
      expect(spy).toHaveBeenCalledTimes(callsAfterMount)
    } finally {
      spy.mockRestore()
    }
  })

  it("advances a recurring personal event to next week's occurrence after the current occurrence ends", async () => {
    mockReads.set(mockTables.calendarEvents, { data: [] })
    mockReads.set(mockTables.personalEvents, {
      data: [
        personalRow({
          uid: "weekly",
          title: "Basketball",
          startsAt: "2026-12-14T16:30:00.000Z",
          endsAt: "2026-12-14T18:00:00.000Z",
          repeat: JSON.stringify({
            from: "2026-12-14",
            shift: 0,
            every: 1,
            unit: "week",
            weekdays: null,
            until: null,
            zone: "Europe/Paris",
          }),
        }),
      ],
    })

    const beforeEnd = new Date("2026-12-14T17:59:00.000Z")
    const { result, rerender } = await renderHook(
      ({ at }: { at: Date }) => useSearchIndex(at),
      { initialProps: { at: beforeEnd } },
    )
    const beforeHits = searchDocuments(result.current.documents, {
      query: "basketball",
      filters: DEFAULT_SEARCH_FILTERS,
      now: beforeEnd,
      displayZone: "Europe/Paris",
    })
    expect(beforeHits.sections[0]?.hits[0]?.document).toMatchObject({
      uid: "weekly",
      day: "2026-12-14",
      startsAt: new Date("2026-12-14T16:30:00.000Z"),
    })

    const afterEnd = new Date("2026-12-14T18:01:00.000Z")
    await rerender({ at: afterEnd })
    const afterHits = searchDocuments(result.current.documents, {
      query: "basketball",
      filters: DEFAULT_SEARCH_FILTERS,
      now: afterEnd,
      displayZone: "Europe/Paris",
    })
    expect(afterHits.sections[0]?.hits[0]?.document).toMatchObject({
      uid: "weekly",
      day: "2026-12-21",
      startsAt: new Date("2026-12-21T16:30:00.000Z"),
    })
  })
})
