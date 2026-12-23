import { act, renderHook } from "@testing-library/react"
import { QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createTestQueryClient } from "@/test/render"
import { useCalendarSync } from "../../business/useCalendarSync"
import { useWorkspaceStore } from "../../store/calendarStore"
import { EMPTY_WORKSPACE } from "../../store/workspaceReducers"

const sync = vi.hoisted(() => vi.fn())
// A whole day passes on false timers, so the request itself is replaced: a
// real HTTP answer would need the real ones.
vi.mock("../calendarServerFns", () => ({ syncCalendarsFn: sync }))

const MINUTE = 60_000

/**
 * A tab kept open for a day: [time the student shows it, minutes it stays
 * visible]. 20 visits, some close together, two long ones.
 */
const VISITS: [string, number][] = [
  ["07:00", 3],
  ["07:08", 1],
  ["07:15", 2],
  ["07:50", 1],
  ["08:00", 1],
  ["09:55", 2],
  ["10:03", 1],
  ["10:12", 1],
  ["12:00", 32],
  ["12:40", 2],
  ["13:25", 1],
  ["13:32", 1],
  ["13:39", 1],
  ["15:30", 2],
  ["15:42", 1],
  ["17:45", 2],
  ["18:00", 47],
  ["20:30", 1],
  ["20:38", 1],
  ["22:00", 2],
]

let visibility: DocumentVisibilityState = "visible"
const setVisibility = (state: DocumentVisibilityState) => {
  visibility = state
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
}

const timeOf = (clock: string) => Date.parse(`2026-12-14T${clock}:00.000Z`)

beforeEach(() => {
  vi.useFakeTimers({ now: timeOf("07:00") })
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  )
  visibility = "visible"
  localStorage.clear()
  useWorkspaceStore.setState(EMPTY_WORKSPACE)
  useWorkspaceStore
    .getState()
    .actions.addCalendar({ token: "token-one", name: "L3" })
  sync.mockReset()
  sync.mockImplementation(({ data }: { data: { tokens: string[] } }) =>
    Promise.resolve(
      data.tokens.map((token) => ({
        calendar: {
          id: token,
          token,
          name: token,
          schoolId: null,
          schoolName: null,
          lastUpdatedAt: null,
        },
        events: [],
      })),
    ),
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it("sends 18 requests during a day of 20 visits", async () => {
  const queryClient = createTestQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  renderHook(() => useCalendarSync(), { wrapper })

  const perVisit: Record<string, number> = {}
  for (const [clock, minutes] of VISITS) {
    // The page opens at the first visit: its request is already sent.
    const before = clock === VISITS[0]![0] ? 0 : sync.mock.calls.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(timeOf(clock) - Date.now())
      setVisibility("visible")
      await vi.advanceTimersByTimeAsync(minutes * MINUTE)
      setVisibility("hidden")
    })
    perVisit[clock] = sync.mock.calls.length - before
  }

  expect(perVisit).toEqual({
    "07:00": 1,
    "07:08": 0,
    "07:15": 1,
    "07:50": 1,
    "08:00": 0,
    "09:55": 1,
    "10:03": 0,
    "10:12": 1,
    // A visible page refreshes every 15 minutes.
    "12:00": 3,
    "12:40": 0,
    "13:25": 1,
    "13:32": 0,
    "13:39": 1,
    "15:30": 1,
    "15:42": 0,
    "17:45": 1,
    "18:00": 4,
    "20:30": 1,
    "20:38": 0,
    "22:00": 1,
  })
  expect(sync).toHaveBeenCalledTimes(18)
})
