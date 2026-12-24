import {
  emptyExamOverrides,
  withForcedExamSubject,
  withForcedExamUid,
} from "@timecalendar/client-core/exams"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import { isExamCalendarEvent } from "./exam-detection"
import { encodeExamOverrides, parseExamOverrides } from "./exam-overrides"

const ECOS = normalizeSubjectKey("ECOS")

describe("the exam marks as a text", () => {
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
