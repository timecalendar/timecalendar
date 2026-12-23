import { describe, expect, it } from "vitest"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { parseSyncedCalendars } from "../data/mappers/calendars"
import {
  resetSubjectRule,
  saveSubjectRule,
  setEventExamStatus,
} from "../store/subjectReducers"
import { parseWorkspace } from "../store/workspacePersistence"
import { EMPTY_WORKSPACE } from "../store/workspaceReducers"
import type { SavedCalendar, WorkspaceState } from "../types"
import {
  applyWorkspaceOverrides,
  collectDistinctSubjects,
  mergeVisibleEvents,
} from "./workspaceEvents"

// Titles past 300 characters, from the sync endpoint's payload to the screen.

const PREFIX = "Droit ".repeat(50)
const JURY = `${PREFIX}Jury`
const LECTURE = `${PREFIX}Cours`
// What the website kept of both titles before.
const CUT = `${PREFIX.slice(0, 299)}…`

const calendar: SavedCalendar = {
  id: "cal-1",
  token: "token-one",
  name: "L3",
  color: "#E91E63",
  visible: true,
}

const eventsTitled = (...raws: (string | Record<string, unknown>)[]) => {
  const [synced] = parseSyncedCalendars([
    {
      calendar: { id: "cal-1", token: "token-one", name: "L3" },
      events: raws.map((raw, i) => ({
        uid: `ev-${i}`,
        type: "td",
        startsAt: `2026-12-15T${10 + i}:00:00.000Z`,
        endsAt: `2026-12-15T${11 + i}:00:00.000Z`,
        ...(typeof raw === "string" ? { title: raw } : raw),
      })),
    },
  ])
  return mergeVisibleEvents([calendar], () => synced?.events ?? [])
}

const show = (
  events: ReturnType<typeof eventsTitled>,
  { subjects, examOverrides }: WorkspaceState = EMPTY_WORKSPACE,
) => ({
  events: applyWorkspaceOverrides(events, subjects, examOverrides),
  subjects: collectDistinctSubjects(events, subjects, examOverrides),
})

describe("a course with a very long title", () => {
  it("is an exam when its title says so past the 300th character", () => {
    const { events } = show(eventsTitled(JURY, LECTURE))
    expect(events.map((event) => event.type)).toEqual(["exam", "td"])
  })

  it("is an exam when a long or late tag says so", () => {
    const tag = (name: string) => ({ name, color: "#000000" })
    const { events } = show(
      eventsTitled(
        { title: "Droit", tags: [tag(`${"Groupe ".repeat(12)}Partiel`)] },
        {
          title: "Droit",
          tags: [...Array.from({ length: 35 }, () => tag("G")), tag("Partiel")],
        },
      ),
    )
    expect(events.map((event) => event.type)).toEqual(["exam", "exam"])
  })

  it("does not share its subject with another one", () => {
    const { subjects } = show(eventsTitled(JURY, LECTURE))
    expect(subjects.map((subject) => subject.key).sort()).toEqual(
      [JURY, LECTURE].map((title) => normalizeSubjectKey(title)).sort(),
    )
  })

  it("is shown cut", () => {
    const { events, subjects } = show(eventsTitled(JURY))
    expect(events[0]).toMatchObject({ title: CUT, originalTitle: JURY })
    expect(subjects[0]).toMatchObject({ displayTitle: CUT, rawTitle: JURY })
  })
})

describe("a subject saved when long titles were cut", () => {
  const key = normalizeSubjectKey(CUT)
  const saved = parseWorkspace(
    JSON.stringify({
      subjects: { [key]: { rawTitle: CUT, note: "Salle 12" } },
      examOverrides: { dismissedSubjects: [key] },
    }),
  )
  const [event] = eventsTitled(JURY)
  if (!event) throw new Error("No event")

  it("still styles its courses and keeps its exam mark", () => {
    const { events, subjects } = show([event], saved)
    expect(events[0]).toMatchObject({
      type: "td",
      subjectKey: key,
      subjectNote: "Salle 12",
      examResolution: { source: "dismissed-subject" },
    })
    expect(subjects).toHaveLength(1)
    expect(subjects[0]).toMatchObject({
      key,
      occurrences: 1,
      examRule: "dismissed",
    })
  })

  it("is found with an exam mark alone", () => {
    const { events } = show([event], { ...saved, subjects: {} })
    expect(events[0]?.examResolution?.source).toBe("dismissed-subject")
  })

  it("is changed and reset in place", () => {
    const edited = saveSubjectRule(saved, { rawTitle: JURY, note: "Salle 14" })
    expect(Object.keys(edited.subjects)).toEqual([key])
    const marked = setEventExamStatus(edited, event, true, "subject")
    expect(marked.examOverrides).toMatchObject({
      forcedSubjects: [key],
      dismissedSubjects: [],
    })
    const reset = resetSubjectRule(marked, key)
    expect(reset.subjects).toEqual({})
    expect(reset.examOverrides.forcedSubjects).toEqual([])
  })

  it("gives way to what is saved under the whole title", () => {
    const whole = normalizeSubjectKey(JURY)
    const both = {
      ...saved,
      examOverrides: { ...saved.examOverrides, forcedSubjects: [whole] },
    }
    expect(show([event], both).events[0]).toMatchObject({
      type: "exam",
      subjectKey: whole,
    })
  })
})
