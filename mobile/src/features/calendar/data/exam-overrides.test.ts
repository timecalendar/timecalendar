import { normalizeSubjectKey } from "@/features/subject-customization/data"
import { remove } from "@/storage"

import {
  findExamKeyword,
  isExamCalendarEvent,
  resolveExamStatus,
} from "./exam-detection"
import {
  emptyExamOverrides,
  encodeExamOverrides,
  EXAM_OVERRIDES_KEYS,
  getSubjectExamOverride,
  normalizeExamSubjectKey,
  parseExamOverrides,
  withClearedExamSubject,
  withClearedExamUid,
  withDismissedExamSubject,
  withDismissedExamUid,
  withForcedExamSubject,
  withForcedExamUid,
} from "./exam-overrides"
import {
  clearExamBySubject,
  clearExamByUid,
  dismissExamBySubject,
  dismissExamByUid,
  getExamOverrides,
  markExamBySubject,
  markExamByUid,
  restoreExamOverrides,
} from "./exam-overrides-store"

describe("exam-overrides parsing & state transitions", () => {
  it("total-parses absent, corrupt, and partially valid JSON", () => {
    expect(parseExamOverrides(undefined)).toEqual(emptyExamOverrides())
    expect(parseExamOverrides("not-json")).toEqual(emptyExamOverrides())
    expect(parseExamOverrides("null")).toEqual(emptyExamOverrides())
    expect(
      parseExamOverrides(
        JSON.stringify({
          forcedUids: ["u1"],
          dismissedUids: [123],
          forcedSubjects: ["ecos"],
          dismissedSubjects: "bad",
        }),
      ),
    ).toEqual({
      forcedUids: ["u1"],
      dismissedUids: [],
      forcedSubjects: ["ecos"],
      dismissedSubjects: [],
    })
  })

  it("round-trips encoded overrides", () => {
    const sample = {
      forcedUids: ["u1"],
      dismissedUids: ["u2"],
      forcedSubjects: ["ecos"],
      dismissedSubjects: ["td preparation examen"],
    }
    expect(parseExamOverrides(encodeExamOverrides(sample))).toEqual(sample)
  })

  it("matches normalizeSubjectKey verbatim", () => {
    const samples = [
      undefined,
      "",
      "  TD  Économie\u200B  ",
      "E\u0301valuation   G2",
      "INF3042_GR2_TD_S1",
    ]
    for (const sample of samples) {
      expect(normalizeExamSubjectKey(sample)).toBe(normalizeSubjectKey(sample))
    }
  })

  it("maintains mutual exclusion between forced and dismissed lists", () => {
    let state = emptyExamOverrides()
    state = withForcedExamUid(state, "u1")
    expect(state.forcedUids).toEqual(["u1"])
    state = withDismissedExamUid(state, "u1")
    expect(state.forcedUids).toEqual([])
    expect(state.dismissedUids).toEqual(["u1"])
    state = withClearedExamUid(state, "u1")
    expect(state).toEqual(emptyExamOverrides())

    state = withForcedExamUid(state, "u2")
    state = withForcedExamSubject(state, "  ECOS  ", "u2")
    expect(state.forcedUids).toEqual([])
    expect(state.forcedSubjects).toEqual(["ecos"])
    expect(getSubjectExamOverride(state, "ECOS")).toBe("forced")

    state = withDismissedExamSubject(state, "ecos")
    expect(state.forcedSubjects).toEqual([])
    expect(state.dismissedSubjects).toEqual(["ecos"])
    expect(getSubjectExamOverride(state, "ECOS")).toBe("dismissed")

    state = withClearedExamSubject(state, "ecos")
    expect(getSubjectExamOverride(state, "ECOS")).toBe("auto")
  })
})

describe("resolveExamStatus precedence", () => {
  it("lets occurrence override beat subject rule and automatic detection", () => {
    const overrides = withForcedExamUid(
      withDismissedExamSubject(emptyExamOverrides(), "TD Physique"),
      "ev-special",
    )
    const forcedRes = resolveExamStatus(
      {
        uid: "ev-special",
        source: "synced",
        type: "td",
        title: "TD Physique",
        tags: [],
      },
      overrides,
    )
    expect(forcedRes).toMatchObject({
      isExam: true,
      source: "manual-occurrence",
      autoDetected: false,
      isOverridden: true,
    })

    const otherRes = resolveExamStatus(
      {
        uid: "ev-other",
        source: "synced",
        type: "exam",
        title: "TD Physique",
        tags: [],
      },
      overrides,
    )
    expect(otherRes).toMatchObject({
      isExam: false,
      source: "dismissed-subject",
      autoDetected: true,
      isOverridden: true,
    })
  })

  it("lets dismissed occurrence beat forced subject and server type", () => {
    const overrides = withDismissedExamUid(
      withForcedExamSubject(emptyExamOverrides(), "ECOS"),
      "ev-skip",
    )
    expect(
      resolveExamStatus(
        {
          uid: "ev-skip",
          source: "synced",
          type: "exam",
          title: "ECOS",
          tags: [],
        },
        overrides,
      ),
    ).toMatchObject({
      isExam: false,
      source: "dismissed-occurrence",
      autoDetected: true,
      isOverridden: true,
    })
  })

  it("never applies subject rules to personal events, but honors uid overrides", () => {
    const subjectRule = withForcedExamSubject(emptyExamOverrides(), "ECOS")
    expect(
      isExamCalendarEvent(
        {
          identity: { source: "personal", uid: "p1" },
          title: "ECOS",
          tags: [],
        },
        new Set(),
        subjectRule,
      ),
    ).toBe(false)

    const uidRule = withForcedExamUid(subjectRule, "p1")
    expect(
      isExamCalendarEvent(
        {
          identity: { source: "personal", uid: "p1" },
          title: "ECOS",
          tags: [],
        },
        new Set(),
        uidRule,
      ),
    ).toBe(true)
  })

  it("reports the matched keyword for explanatory copy", () => {
    expect(findExamKeyword("Partiel d'Algèbre")).toBe("partiel")
    expect(findExamKeyword("TD Analyse")).toBeUndefined()
    expect(
      resolveExamStatus({
        uid: "e1",
        source: "synced",
        type: "class",
        title: "Partiel d'Algèbre",
        tags: [],
      }),
    ).toMatchObject({
      isExam: true,
      source: "keyword",
      autoDetected: true,
      isOverridden: false,
      matchedKeyword: "partiel",
    })
  })
})

describe("exam-overrides MMKV store", () => {
  beforeEach(() => {
    remove(EXAM_OVERRIDES_KEYS.set)
  })

  it("round-trips occurrence, subject, and snapshot restore operations", () => {
    expect(getExamOverrides()).toEqual(emptyExamOverrides())
    markExamByUid("ev-1")
    expect(getExamOverrides().forcedUids).toEqual(["ev-1"])

    const snapshot = getExamOverrides()
    dismissExamByUid("ev-1")
    expect(getExamOverrides().dismissedUids).toEqual(["ev-1"])

    clearExamByUid("ev-1")
    expect(getExamOverrides()).toEqual(emptyExamOverrides())

    markExamBySubject("ECOS", "ev-2")
    expect(getExamOverrides().forcedSubjects).toEqual(["ecos"])

    dismissExamBySubject("ECOS")
    expect(getExamOverrides().dismissedSubjects).toEqual(["ecos"])

    clearExamBySubject("ECOS")
    expect(getExamOverrides()).toEqual(emptyExamOverrides())

    restoreExamOverrides(snapshot)
    expect(getExamOverrides()).toEqual(snapshot)
  })
})
