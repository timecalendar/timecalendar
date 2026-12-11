import { describe, expect, it } from "vitest"
import {
  applyWorkspaceOverrides,
  collectDistinctSubjects,
  createWorkspaceStore,
  parseWorkspace,
  WORKSPACE_STORAGE_KEY,
} from "../store/calendarStore"
import type { WorkspaceEvent } from "../types"
import { EMPTY_EXAM_OVERRIDES } from "./examDetection"
import { buildSubjectRule, normalizeSubjectKey } from "./subjectOverrides"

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

    store.saveSubjectRule({
      rawTitle: "INF3042_TD_G2",
      customTitle: "Algo",
      customColor: "#6A1B9A",
      emoji: "💻",
      note: "Bâtiment Nautibus",
      examRule: "forced",
    })
    store.markExamByUid("ev-9")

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

    store.resetSubjectRule("INF3042_TD_G2")
    expect(store.getSnapshot().subjects).toEqual({})
    expect(store.getSnapshot().examOverrides.forcedSubjects).toEqual([])
  })

  it("clears subject exam rules on resetAllSubjectRules and preserves >200-char rawTitle keys", () => {
    const storage = memoryStorage()
    const store = createWorkspaceStore(storage)
    const longTitle = `${"UE-INF-".repeat(35)}LONG-TITLE`
    store.saveSubjectRule({
      rawTitle: longTitle,
      customTitle: "Court",
      examRule: "forced",
    })
    store.markExamByUid("ev-keep")

    const reloaded = parseWorkspace(storage.getItem(WORKSPACE_STORAGE_KEY))
    expect(reloaded.subjects[normalizeSubjectKey(longTitle)]?.customTitle).toBe(
      "Court",
    )

    const beforeReset = store.getSnapshot()
    store.resetAllSubjectRules()
    expect(store.getSnapshot().subjects).toEqual({})
    expect(store.getSnapshot().examOverrides.forcedSubjects).toEqual([])
    expect(store.getSnapshot().examOverrides.forcedUids).toEqual(["ev-keep"])

    store.restoreSubjectRulesSnapshot({
      subjects: beforeReset.subjects,
      examOverrides: beforeReset.examOverrides,
    })
    expect(
      store.getSnapshot().subjects[normalizeSubjectKey(longTitle)]?.customTitle,
    ).toBe("Court")
    expect(store.getSnapshot().examOverrides.forcedSubjects).toEqual([
      normalizeSubjectKey(longTitle),
    ])
  })
})
