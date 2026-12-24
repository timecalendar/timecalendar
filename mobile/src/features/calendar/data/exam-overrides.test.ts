import {
  emptyExamOverrides,
  withForcedExamSubject,
  withForcedExamUid,
} from "@timecalendar/client-core/exams"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import { remove } from "@/storage"

import { isExamCalendarEvent } from "./exam-detection"
import {
  encodeExamOverrides,
  EXAM_OVERRIDES_KEYS,
  parseExamOverrides,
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

const ECOS = normalizeSubjectKey("ECOS")

describe("exam-overrides parsing", () => {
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
})

describe("exam marks on the phone's events", () => {
  it("never applies subject rules to personal events, but honors uid overrides", () => {
    const subjectRule = withForcedExamSubject(emptyExamOverrides(), ECOS)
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

    markExamBySubject(ECOS, "ev-2")
    expect(getExamOverrides().forcedSubjects).toEqual(["ecos"])

    dismissExamBySubject(ECOS)
    expect(getExamOverrides().dismissedSubjects).toEqual(["ecos"])

    clearExamBySubject(ECOS)
    expect(getExamOverrides()).toEqual(emptyExamOverrides())

    restoreExamOverrides(snapshot)
    expect(getExamOverrides()).toEqual(snapshot)
  })
})
