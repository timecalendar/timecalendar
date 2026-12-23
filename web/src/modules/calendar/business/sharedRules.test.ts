import rules from "@timecalendar/client-core/examples/rules.json"
import { describe, expect, it } from "vitest"
import { parseCalendarEvent } from "../data/mappers/calendars"
import { useWorkspaceStore, workspaceActions } from "../store/calendarStore"
import { EMPTY_WORKSPACE } from "../store/workspaceDefaults"
import { openTestWorkspace } from "../testing/workspace"
import type { WorkspaceEvent } from "../types"
import { buildSubjectRule } from "./subjectOverrides"
import {
  applyWorkspaceOverrides,
  collectDistinctSubjects,
} from "./workspaceEvents"

// The table of examples the phone's rules pass too, run through the calendar:
// what a student sees here is what the phone shows.

const makeEvent = (overrides: Partial<WorkspaceEvent>): WorkspaceEvent => ({
  key: "cal-1:ev-1:2026-12-15T08:00:00.000Z",
  uid: "ev-1",
  title: "",
  start: "2026-12-15T08:00:00.000Z",
  end: "2026-12-15T10:00:00.000Z",
  allDay: false,
  type: "class",
  color: "#3B82F6",
  location: null,
  description: null,
  teachers: [],
  tags: [],
  canceled: false,
  calendarId: "cal-1",
  calendarName: "L3 Info",
  calendarColor: "#E91E63",
  ...overrides,
})

/** A course as the school's feed gives it, read by the real parser. */
const feedEvent = (raw: Record<string, unknown>): WorkspaceEvent => {
  const parsed = parseCalendarEvent({
    uid: "ev-0",
    type: "td",
    startsAt: "2026-12-15T08:00:00.000Z",
    endsAt: "2026-12-15T10:00:00.000Z",
    ...raw,
  })
  if (!parsed) throw new Error("The parser dropped the event")
  return makeEvent(parsed)
}

const typeOf = (title: string) =>
  applyWorkspaceOverrides(
    [feedEvent({ title, type: "class" })],
    {},
    EMPTY_WORKSPACE.examOverrides,
  )[0]?.type

describe("the calendar follows the shared rules", () => {
  it.each(rules.examTitles.exam)("shows %j as an exam", (title) => {
    expect(typeOf(title)).toBe("exam")
  })

  it.each(rules.examTitles.notExam.filter(Boolean))(
    "shows %j as a class",
    (title) => {
      expect(typeOf(title)).toBe("class")
    },
  )

  it.each(rules.subjectKeys)(
    "files $title under $key",
    async ({ title, key }) => {
      const subjects = collectDistinctSubjects(
        [makeEvent({ title })],
        {},
        EMPTY_WORKSPACE.examOverrides,
      )
      expect(subjects.map((subject) => subject.key)).toEqual(key ? [key] : [])
      await openTestWorkspace()
      await workspaceActions.saveSubject({ rawTitle: title, note: "n" })
      expect(Object.keys(useWorkspaceStore.getState().subjects)).toEqual(
        key ? [key] : [],
      )
    },
  )

  it.each(rules.texts)("saves the $field $value", (example) => {
    const isNote = example.field === "note"
    const rule = buildSubjectRule({
      rawTitle: "X",
      emoji: "📚",
      ...(isNote ? { note: example.value } : { customTitle: example.value }),
    })
    const saved = isNote ? rule?.note : rule?.customTitle
    expect(saved ?? null).toBe(example.cleaned)
  })

  it.each(rules.colors)("saves the color $value", ({ value, color }) => {
    const rule = buildSubjectRule({
      rawTitle: "X",
      emoji: "📚",
      customColor: value,
    })
    expect(rule?.customColor ?? null).toBe(color)
  })

  it("reads a title past the 300 characters shown on screen", () => {
    const long = "Droit ".repeat(50)
    expect(typeOf(`${long}Jury`)).toBe("exam")
    expect(typeOf(`Jury ${long}`)).toBe("exam")
    const subjects = collectDistinctSubjects(
      [feedEvent({ title: `${long}Jury` }), feedEvent({ title: `${long}TD` })],
      {},
      EMPTY_WORKSPACE.examOverrides,
    )
    expect(subjects.map((subject) => subject.occurrences)).toEqual([1, 1])
  })

  // The website has no personal event, and its parser drops untitled ones.
  it.each(
    rules.examStatuses.filter(
      ({ event }) => !("source" in event) && event.title !== null,
    ),
  )("resolves $name", ({ event, overrides, expected }) => {
    const raw = event as {
      uid?: string
      type?: string
      title: string
      originalTitle?: string
      tags: string[]
    }
    const [shown] = applyWorkspaceOverrides(
      [
        {
          ...feedEvent({
            ...raw,
            uid: raw.uid ?? "ev-0",
            tags: raw.tags.map((name) => ({ name, color: "#000000" })),
          }),
          ...(raw.originalTitle ? { originalTitle: raw.originalTitle } : {}),
        },
      ],
      {},
      overrides,
    )
    expect(shown?.examResolution).toMatchObject(expected)
    expect(shown?.type === "exam").toBe(expected.isExam)
  })

  it.each(rules.examTypes)("reads the type $type", ({ type, isExam }) => {
    expect(feedEvent({ title: "Maths", type }).type === "exam").toBe(isExam)
  })

  it.each(rules.examLookups.filter(({ title }) => title.trim() !== ""))(
    "presents $title as $examRule in the list of subjects",
    ({ title, overrides, examRule }) => {
      const [subject] = collectDistinctSubjects(
        [feedEvent({ title })],
        {},
        overrides,
      )
      expect(subject?.examRule).toBe(examRule)
      expect(subject?.isCustomized).toBe(examRule !== "auto")
    },
  )
})
