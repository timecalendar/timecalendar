import { describe, expect, it } from "vitest"
import { EMPTY_EXAM_OVERRIDES } from "@timecalendar/client-core/exams"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { createWorkspaceStore } from "../store/calendarStore"
import { parseWorkspace } from "../store/workspacePersistence"
import { WORKSPACE_STORAGE_KEY } from "../store/workspaceReducers"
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

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
    removeItem: (key: string) => {
      data.delete(key)
    },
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
  const open = () => {
    const storage = memoryStorage()
    storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(saved))
    const store = createWorkspaceStore(storage)
    const stored = (): unknown =>
      JSON.parse(storage.getItem(WORKSPACE_STORAGE_KEY) ?? "null")
    return { store, stored, actions: store.getState().actions }
  }
  const listed = (store: ReturnType<typeof open>["store"]) => {
    const { subjects, examOverrides } = store.getState()
    return new Map(
      collectDistinctSubjects(events, subjects, examOverrides).map(
        (subject) => [subject.key, subject],
      ),
    )
  }

  it("keeps each one's style and exam mark across reloads", () => {
    expect([firstKey, secondKey]).toEqual(Object.keys(saved.subjects))
    const { store, stored, actions } = open()
    actions.setPreferences({ sidebarOpen: true })
    expect(stored()).toEqual(saved)

    const { subjects, examOverrides } = store.getState()
    const shown = applyWorkspaceOverrides(events, subjects, examOverrides)
    expect(shown).toMatchObject([
      { type: "exam", subjectNote: "Amphi A", title: `📊 ${FIRST}` },
      { type: "class", color: "#2E7D32", title: SECOND },
    ])
    expect(listed(store).get(firstKey)?.examRule).toBe("forced")
    expect(listed(store).get(secondKey)?.examRule).toBe("dismissed")
  })

  it("saves the first one again under its own key", () => {
    const { store, stored, actions } = open()
    const subject = listed(store).get(firstKey)
    if (!subject) throw new Error("The subject is not listed")
    actions.saveSubjectRule({
      key: subject.key,
      rawTitle: subject.rawTitle,
      emoji: "📊",
      note: "Amphi A",
      examRule: "forced",
    })
    expect(stored()).toEqual(saved)
    actions.setEventExamStatus(events[0]!, true, "subject")
    expect(stored()).toEqual(saved)
  })

  it("resets the first one alone", () => {
    const { store, actions } = open()
    actions.resetSubjectRule(firstKey)
    expect(store.getState().subjects).toEqual({
      économie: saved.subjects.économie,
    })
    expect(store.getState().examOverrides).toMatchObject({
      forcedSubjects: [],
      dismissedSubjects: ["économie"],
    })
  })
})

describe("web subjectOverrides & store persistence", () => {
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

  it("persists subjects and exam overrides in localStorage and recovers cleanly", () => {
    const storage = memoryStorage()
    const store = createWorkspaceStore(storage)

    store.getState().actions.saveSubjectRule({
      rawTitle: "INF3042_TD_G2",
      customTitle: "Algo",
      customColor: "#6A1B9A",
      emoji: "💻",
      note: "Bâtiment Nautibus",
      examRule: "forced",
    })
    store.getState().actions.markExamByUid("ev-9")

    const reloaded = parseWorkspace(storage.getItem(WORKSPACE_STORAGE_KEY))
    expect(reloaded.subjects.inf3042_td_g2).toEqual({
      rawTitle: "INF3042_TD_G2",
      customTitle: "Algo",
      customColor: "#6A1B9A",
      emoji: "💻",
      note: "Bâtiment Nautibus",
    })
    expect(reloaded.examOverrides.forcedSubjects).toEqual(["inf3042_td_g2"])
    expect(reloaded.examOverrides.forcedUids).toEqual(["ev-9"])

    const distinct = collectDistinctSubjects(
      [makeEvent({ title: "Maths" })],
      reloaded.subjects,
      reloaded.examOverrides,
    )
    expect(distinct[0]).toMatchObject({
      key: "inf3042_td_g2",
      displayTitle: "💻 Algo",
      occurrences: 0,
      examRule: "forced",
      isCustomized: true,
    })
    expect(distinct[1]).toMatchObject({
      key: "maths",
      occurrences: 1,
      isCustomized: false,
    })

    store
      .getState()
      .actions.resetSubjectRule(normalizeSubjectKey("INF3042_TD_G2"))
    expect(store.getState().subjects).toEqual({})
    expect(store.getState().examOverrides.forcedSubjects).toEqual([])
  })

  it("clears subject exam rules on resetAllSubjectRules and preserves >200-char rawTitle keys", () => {
    const storage = memoryStorage()
    const store = createWorkspaceStore(storage)
    const longTitle = `${"UE-INF-".repeat(35)}LONG-TITLE`
    store.getState().actions.saveSubjectRule({
      rawTitle: longTitle,
      customTitle: "Court",
      examRule: "forced",
    })
    store.getState().actions.markExamByUid("ev-keep")

    const reloaded = parseWorkspace(storage.getItem(WORKSPACE_STORAGE_KEY))
    expect(reloaded.subjects[normalizeSubjectKey(longTitle)]?.customTitle).toBe(
      "Court",
    )

    const beforeReset = store.getState()
    store.getState().actions.resetAllSubjectRules()
    expect(store.getState().subjects).toEqual({})
    expect(store.getState().examOverrides.forcedSubjects).toEqual([])
    expect(store.getState().examOverrides.forcedUids).toEqual(["ev-keep"])

    store.getState().actions.restoreSubjectRulesSnapshot({
      subjects: beforeReset.subjects,
      examOverrides: beforeReset.examOverrides,
    })
    expect(
      store.getState().subjects[normalizeSubjectKey(longTitle)]?.customTitle,
    ).toBe("Court")
    expect(store.getState().examOverrides.forcedSubjects).toEqual([
      normalizeSubjectKey(longTitle),
    ])
  })
})
