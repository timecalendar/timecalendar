import { describe, expect, it } from "vitest"
import { EMPTY_EXAM_OVERRIDES } from "@timecalendar/client-core/exams"
import type { CalendarEventData, SavedCalendar } from "../types"
import { subjectKeyOf } from "./longTitles"
import { applyWorkspaceOverrides, mergeVisibleEvents } from "./workspaceEvents"

const calendar = (
  name: string,
  token: string,
  visible = true,
): SavedCalendar => ({
  id: `id-${name}`,
  token,
  name,
  color: "#E91E63",
  visible,
})

const event = (
  overrides: Partial<CalendarEventData> = {},
): CalendarEventData => ({
  uid: "evt-1",
  title: "Réseaux",
  start: "2026-12-14T08:30:00.000Z",
  end: "2026-12-14T10:30:00.000Z",
  allDay: false,
  type: "cm",
  color: "#0EA5E9",
  location: "Amphi B",
  description: null,
  teachers: [],
  tags: [],
  canceled: false,
  ...overrides,
})

describe("mergeVisibleEvents", () => {
  it("merges visible calendars, tags each event and drops duplicates", () => {
    const events: Record<string, CalendarEventData[]> = {
      "token-one": [
        event({
          uid: "late",
          start: "2026-12-14T12:00:00.000Z",
          end: "2026-12-14T13:00:00.000Z",
        }),
        event(),
        event(),
      ],
      "token-two": [event()],
      "token-six": [event({ uid: "hidden" })],
    }
    const merged = mergeVisibleEvents(
      [
        calendar("A", "token-one"),
        calendar("B", "token-two"),
        calendar("C", "token-six", false),
      ],
      (calendar) => events[calendar.token] ?? [],
    )
    expect(merged.map((e) => [e.calendarName, e.uid])).toEqual([
      ["A", "evt-1"],
      ["B", "evt-1"],
      ["A", "late"],
    ])
    expect(new Set(merged.map((e) => e.key)).size).toBe(3)
    expect(merged[0]).toMatchObject({
      key: "id-A:evt-1:2026-12-14T08:30:00.000Z:réseaux",
      calendarColor: "#E91E63",
    })
  })
})

describe("applyWorkspaceOverrides", () => {
  const shown = (overrides: Partial<CalendarEventData>, forcedUids: string[]) =>
    applyWorkspaceOverrides(
      mergeVisibleEvents([calendar("A", "token-one")], () => [
        event(overrides),
      ]),
      {},
      { ...EMPTY_EXAM_OVERRIDES, forcedUids },
    )[0]

  it("finds the marks of ids that were trimmed or cut", () => {
    expect(shown({ uid: " evt-1 " }, ["evt-1"])?.type).toBe("exam")
    const cut = `${"x".repeat(299)}…`
    expect(shown({ uid: "x".repeat(400) }, [cut])?.type).toBe("exam")
    expect(shown({ uid: "x".repeat(299) }, [cut])?.type).toBe("cm")
  })

  it("looks for an exam in the whole title, whatever its new name", () => {
    const statusOf = (end: string, forced: string[] = []) => {
      const rawTitle = `${"x".repeat(294)} ${end}`
      const key = subjectKeyOf(rawTitle)
      const [renamed] = applyWorkspaceOverrides(
        mergeVisibleEvents([calendar("A", "token-one")], () => [
          event({ title: rawTitle }),
        ]),
        { [key]: { rawTitle, customTitle: "Algèbre" } },
        { ...EMPTY_EXAM_OVERRIDES, forcedSubjects: forced.map(subjectKeyOf) },
      )
      return renamed?.examResolution
    }
    expect(statusOf("groupe 4 examen")).toMatchObject({
      isExam: true,
      source: "keyword",
    })
    // Cut, this one ends with "exam…".
    expect(statusOf("examinatrice")?.isExam).toBe(false)
    const title = `${"x".repeat(294)} examinatrice`
    expect(statusOf("examinatrice", [title])?.source).toBe("manual-subject")
  })

  it("cuts a long title on screen only", () => {
    const title = `Groupes ${"A1, ".repeat(100)}fin`
    const result = shown({ title }, [])
    expect(result?.title).toHaveLength(300)
    expect(result?.originalTitle).toBe(title)
  })
})
