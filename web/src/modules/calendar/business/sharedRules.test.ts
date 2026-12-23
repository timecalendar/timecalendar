import rules from "@timecalendar/client-core/examples/rules.json"
import { describe, expect, it } from "vitest"
import { saveSubjectRule } from "../store/subjectReducers"
import { EMPTY_WORKSPACE } from "../store/workspaceReducers"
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

const typeOf = (title: string) =>
  applyWorkspaceOverrides(
    [makeEvent({ title })],
    {},
    EMPTY_WORKSPACE.examOverrides,
  )[0]?.type

describe("the calendar follows the shared rules", () => {
  it.each(rules.examTitles.exam)("shows %j as an exam", (title) => {
    expect(typeOf(title)).toBe("exam")
  })

  it.each(rules.examTitles.notExam)("shows %j as a class", (title) => {
    expect(typeOf(title)).toBe("class")
  })

  it.each(rules.subjectKeys)("files $title under $key", ({ title, key }) => {
    const subjects = collectDistinctSubjects(
      [makeEvent({ title })],
      {},
      EMPTY_WORKSPACE.examOverrides,
    )
    expect(subjects.map((subject) => subject.key)).toEqual(key ? [key] : [])
    const saved = saveSubjectRule(EMPTY_WORKSPACE, {
      rawTitle: title,
      note: "n",
    })
    expect(Object.keys(saved.subjects)).toEqual(key ? [key] : [])
  })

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

  // Personal events do not exist on the website.
  it.each(rules.examStatuses.filter((example) => !("source" in example.event)))(
    "resolves $name",
    ({ event, overrides, expected }) => {
      const raw = event as {
        uid?: string
        type?: string
        title: string | null
        originalTitle?: string
        tags: string[]
      }
      const [shown] = applyWorkspaceOverrides(
        [
          makeEvent({
            uid: raw.uid ?? "ev-0",
            title: raw.title ?? "",
            type: raw.type?.trim().toLowerCase() === "exam" ? "exam" : "td",
            tags: raw.tags.map((name) => ({ name, color: "#000000" })),
            ...(raw.originalTitle ? { originalTitle: raw.originalTitle } : {}),
          }),
        ],
        {},
        overrides,
      )
      expect(shown?.examResolution).toMatchObject(expected)
      expect(shown?.type === "exam").toBe(expected.isExam)
    },
  )
})
