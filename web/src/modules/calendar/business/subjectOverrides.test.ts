import { beforeEach, describe, expect, it, vi } from "vitest"
import { EMPTY_EXAM_OVERRIDES } from "@timecalendar/client-core/exams"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "../store/calendarStore"
import { LEGACY_STORAGE_KEY } from "../store/legacyWorkspace"
import { createMemoryBackend } from "../store/workspaceBackend"
import type { WorkspaceEvent } from "../types"
import { buildSubjectRule } from "./subjectOverrides"
import {
  applyWorkspaceOverrides,
  collectDistinctSubjects,
} from "./workspaceEvents"

function makeEvent(overrides: Partial<WorkspaceEvent> = {}): WorkspaceEvent {
  return {
    key: "cal-1:ev-1:2026-12-15T08:00:00.000Z",
    uid: "ev-1",
    title: "INF3042_TD_G2",
    start: "2026-12-15T08:00:00.000Z",
    end: "2026-12-15T10:00:00.000Z",
    allDay: false,
    type: "td",
    color: "#3B82F6",
    location: "Salle B104",
    description: null,
    teachers: [],
    tags: [],
    canceled: false,
    calendarId: "cal-1",
    calendarName: "L3 Info",
    calendarColor: "#E91E63",
    ...overrides,
  }
}

describe("a workspace with two subjects an invisible character apart", () => {
  // The key of the first title, normalised again, is the key of the second.
  const FIRST = "E\u200B\u0301conomie"
  const SECOND = "Économie"
  const firstKey = normalizeSubjectKey(FIRST)
  const secondKey = normalizeSubjectKey(SECOND)
  // As the website stored it before it used the shared rules.
  const saved = {
    calendars: [],
    preferences: { view: "week", sidebarOpen: true },
    eventCache: {},
    subjects: {
      "e\u0301conomie": { rawTitle: FIRST, emoji: "📊", note: "Amphi A" },
      économie: { rawTitle: SECOND, customColor: "#2E7D32" },
    },
    examOverrides: {
      forcedUids: [],
      dismissedUids: [],
      forcedSubjects: ["e\u0301conomie"],
      dismissedSubjects: ["économie"],
    },
  }
  const events = [
    makeEvent({ uid: "first", title: FIRST }),
    makeEvent({ uid: "second", title: SECOND, type: "exam" }),
  ]
  const state = () => useWorkspaceStore.getState()
  const listed = () =>
    new Map(
      collectDistinctSubjects(
        events,
        state().subjects,
        state().examOverrides,
      ).map((subject) => [subject.key, subject]),
    )

  beforeEach(async () => {
    await closeWorkspace()
    localStorage.clear()
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(saved))
    const backend = createMemoryBackend()
    // Every subject must be there before the test edits one.
    await openWorkspace(() => Promise.resolve(backend))
    await vi.waitFor(() => expect(state().subjects).not.toEqual({}))
  })

  it("keeps each one's style and exam mark", () => {
    expect([firstKey, secondKey]).toEqual(Object.keys(saved.subjects))
    expect(state().subjects).toEqual(saved.subjects)
    expect(state().examOverrides).toEqual(saved.examOverrides)
    const shown = applyWorkspaceOverrides(
      events,
      state().subjects,
      state().examOverrides,
    )
    expect(shown).toMatchObject([
      { type: "exam", subjectNote: "Amphi A", title: `📊 ${FIRST}` },
      { type: "class", color: "#2E7D32", title: SECOND },
    ])
    expect(listed().get(firstKey)?.examRule).toBe("forced")
    expect(listed().get(secondKey)?.examRule).toBe("dismissed")
  })

  it("saves the first one again under its own key", async () => {
    const subject = listed().get(firstKey)
    if (!subject) throw new Error("The subject is not listed")
    await workspaceActions.saveSubject({
      key: subject.key,
      rawTitle: subject.rawTitle,
      emoji: "📊",
      note: "Amphi B",
      examRule: "forced",
    })
    await workspaceActions.setEventExamStatus(events[0]!, true, "subject")
    expect(state().subjects).toEqual({
      ...saved.subjects,
      [firstKey]: { rawTitle: FIRST, emoji: "📊", note: "Amphi B" },
    })
    expect(state().examOverrides).toEqual(saved.examOverrides)
  })

  it("resets the first one alone", async () => {
    await workspaceActions.resetSubject(firstKey)
    expect(state().subjects).toEqual({ économie: saved.subjects.économie })
    expect(state().examOverrides).toMatchObject({
      forcedSubjects: [],
      dismissedSubjects: ["économie"],
    })
  })
})

describe("web subjectOverrides", () => {
  it("normalizes subject keys consistently across cosmetic feed drift", () => {
    expect(normalizeSubjectKey("  INF3042   TD\u200B ")).toBe("inf3042 td")
    expect(normalizeSubjectKey("E\u0301conomie")).toBe("économie")
    expect(normalizeSubjectKey("")).toBe("")
  })

  it("drops empty subject rules when nothing is customized", () => {
    expect(
      buildSubjectRule({
        rawTitle: "INF3042_TD_G2",
        customTitle: "INF3042_TD_G2",
        customColor: "not-a-hex",
        emoji: "   ",
        note: "",
      }),
    ).toBeNull()
  })

  it("applies custom subject styling and tri-state exam overrides onto events", () => {
    const raw = [
      makeEvent({ uid: "u1", title: "INF3042_TD_G2", type: "td" }),
      makeEvent({
        key: "cal-1:u2:2026-12-16T08:00:00.000Z",
        uid: "u2",
        title: "Partiel Réseaux",
        type: "exam",
      }),
    ]
    const subjects = {
      inf3042_td_g2: {
        rawTitle: "INF3042_TD_G2",
        customTitle: "Algorithmique",
        customColor: "#2E7D32",
        emoji: "💻",
        note: "Apporter PC",
      },
    }
    const examOverrides = {
      ...EMPTY_EXAM_OVERRIDES,
      forcedUids: ["u1"],
      dismissedUids: ["u2"],
    }

    const enriched = applyWorkspaceOverrides(raw, subjects, examOverrides)
    expect(enriched[0]).toMatchObject({
      title: "💻 Algorithmique",
      originalTitle: "INF3042_TD_G2",
      color: "#2E7D32",
      subjectNote: "Apporter PC",
      type: "exam",
      isCustomized: true,
      examResolution: { isExam: true, source: "manual-occurrence" },
    })
    expect(enriched[1]).toMatchObject({
      title: "Partiel Réseaux",
      type: "class",
      examResolution: {
        isExam: false,
        source: "dismissed-occurrence",
        autoDetected: true,
      },
    })
  })

  it("lists a customized subject that has no class any more", () => {
    const distinct = collectDistinctSubjects(
      [makeEvent({ title: "Maths" })],
      {
        inf3042_td_g2: {
          rawTitle: "INF3042_TD_G2",
          customTitle: "Algo",
          emoji: "💻",
        },
      },
      { ...EMPTY_EXAM_OVERRIDES, forcedSubjects: ["inf3042_td_g2"] },
    )
    expect(distinct).toMatchObject([
      {
        key: "inf3042_td_g2",
        displayTitle: "💻 Algo",
        occurrences: 0,
        examRule: "forced",
        isCustomized: true,
      },
      { key: "maths", occurrences: 1, isCustomized: false },
    ])
  })
})
