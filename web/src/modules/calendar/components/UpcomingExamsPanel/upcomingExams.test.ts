import { describe, expect, it } from "vitest"
import type { WorkspaceEvent } from "../../types"
import { collectUpcomingExams } from "./upcomingExams"

const makeWorkspaceEvent = (
  overrides: Partial<WorkspaceEvent> = {},
): WorkspaceEvent => ({
  key: overrides.key ?? overrides.uid ?? "evt-1",
  uid: "evt-1",
  title: "Réseaux",
  start: "2026-12-10T08:00:00.000Z",
  end: "2026-12-10T10:00:00.000Z",
  allDay: false,
  type: "cm",
  color: "#0EA5E9",
  location: "Amphi B",
  description: null,
  teachers: [],
  tags: [],
  canceled: false,
  calendarId: "c1",
  calendarName: "L3",
  calendarColor: "#0EA5E9",
  ...overrides,
})

describe("collectUpcomingExams", () => {
  it("keeps an ongoing 5-day exam (Dec 27–31 viewed on Dec 30) when there are >64 events", () => {
    const now = new Date("2026-12-30T10:00:00.000Z")
    const events: WorkspaceEvent[] = []

    // 70 earlier classes in November / December so total events > 64.
    for (let i = 0; i < 70; i++) {
      const start = new Date(
        Date.UTC(2026, 10, 1, 8, 0, 0) + i * 12 * 60 * 60 * 1000,
      )
      const end = new Date(start.getTime() + 2 * 60 * 60 * 1000)
      events.push(
        makeWorkspaceEvent({
          uid: `class-${i}`,
          title: `Cours ${i}`,
          start: start.toISOString(),
          end: end.toISOString(),
        }),
      )
    }

    const ongoingExam = makeWorkspaceEvent({
      uid: "exam-5day",
      title: "Partiels semestre 1",
      type: "exam",
      start: "2026-12-27T08:00:00.000Z",
      end: "2026-12-31T18:00:00.000Z",
    })
    events.push(ongoingExam)

    // Add future events well past the 30-day horizon too.
    for (let i = 0; i < 15; i++) {
      const start = new Date(
        Date.UTC(2027, 1, 5, 8, 0, 0) + i * 24 * 60 * 60 * 1000,
      )
      const end = new Date(start.getTime() + 2 * 60 * 60 * 1000)
      events.push(
        makeWorkspaceEvent({
          uid: `future-exam-${i}`,
          title: `Examen lointain ${i}`,
          type: "exam",
          start: start.toISOString(),
          end: end.toISOString(),
        }),
      )
    }

    events.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))
    expect(events.length).toBeGreaterThan(64)

    const result = collectUpcomingExams(events, now)
    expect(result.upcoming.map((e) => e.uid)).toEqual(["exam-5day"])
  })

  it("keeps an ongoing multi-day all-day exam with >64 events", () => {
    const now = new Date("2026-12-30T10:00:00.000Z")
    const events: WorkspaceEvent[] = Array.from({ length: 70 }, (_, i) => {
      const start = new Date(
        Date.UTC(2026, 9, 1, 8, 0, 0) + i * 24 * 60 * 60 * 1000,
      )
      const end = new Date(start.getTime() + 2 * 60 * 60 * 1000)
      return makeWorkspaceEvent({
        uid: `class-${i}`,
        start: start.toISOString(),
        end: end.toISOString(),
      })
    })

    events.push(
      makeWorkspaceEvent({
        uid: "allday-exam",
        title: "Semaine d'examens",
        type: "exam",
        allDay: true,
        start: "2026-12-27",
        end: "2027-01-01",
      }),
    )

    events.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))
    const result = collectUpcomingExams(events, now)
    expect(result.upcoming.map((e) => e.uid)).toEqual(["allday-exam"])
  })
})
