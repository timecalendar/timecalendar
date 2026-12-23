import { describe, expect, it } from "vitest"
import rules from "../examples/rules.json"
import type * as Exams from "../src/exams"

const UID_CHANGES = [
  "withForcedExamUid",
  "withDismissedExamUid",
  "withClearedExamUid",
] as const
const SUBJECT_CHANGES = [
  "withForcedExamSubject",
  "withDismissedExamSubject",
  "withClearedExamSubject",
] as const
type SubjectChange = (typeof SUBJECT_CHANGES)[number]

export type ExamDetection = Pick<
  typeof Exams,
  | "EXAM_EVENT_TYPE"
  | "findExamKeyword"
  | "foldExamText"
  | "hasExamKeyword"
  | "isExamEvent"
  | "isExamType"
  | "resolveExamStatus"
>

/** The student's marks, each subject given by its raw title. */
export type ExamMarks = Pick<
  typeof Exams,
  | (typeof UID_CHANGES)[number]
  | "EMPTY_EXAM_OVERRIDES"
  | "emptyExamOverrides"
  | "toExamOverridesLookup"
> &
  Record<
    SubjectChange,
    (
      set: Exams.ExamOverridesSet,
      rawTitle: string,
      uidToClear?: string,
    ) => Exams.ExamOverridesSet
  > & {
    getSubjectExamOverride: (
      set: Exams.ExamOverridesSet,
      rawTitle: string | undefined,
    ) => Exams.SubjectExamOverride
  }

/** One copy of the rules: the package's, or the phone's. */
export type RuleCopy = {
  /** Every function that computes a subject key. */
  subjectKeys: readonly ((title: string | undefined) => string)[]
  cleanTitle: (value: string) => string | undefined
  cleanNote: (value: string) => string | undefined
  cleanColor: (value: string) => string | undefined
  exams: ExamDetection & ExamMarks
}

const changeNamed = (name: string) => {
  const change = [...UID_CHANGES, ...SUBJECT_CHANGES].find(
    (candidate) => candidate === name,
  )
  if (!change) throw new Error(`Unknown change ${name}`)
  return change
}

const NO_MARKS = {
  forcedUids: [],
  dismissedUids: [],
  forcedSubjects: [],
  dismissedSubjects: [],
}

/** Runs the whole table of examples (examples/rules.json) on one copy. */
export function describeExamples(name: string, copy: RuleCopy) {
  describe(name, () => {
    it.each(rules.subjectKeys)("gives $title the key $key", (example) => {
      for (const keyOf of copy.subjectKeys)
        expect(keyOf(example.title)).toBe(example.key)
    })

    it("gives a missing title the empty key", () => {
      for (const keyOf of copy.subjectKeys) expect(keyOf(undefined)).toBe("")
    })

    it.each(rules.texts)("cleans the $field $value", (example) => {
      const clean = example.field === "note" ? copy.cleanNote : copy.cleanTitle
      expect(clean(example.value) ?? null).toBe(example.cleaned)
    })

    it.each(rules.colors)("reads the color $value", (example) => {
      expect(copy.cleanColor(example.value) ?? null).toBe(example.color)
    })

    it.each(rules.foldedTexts)("folds $text", ({ text, folded }) => {
      expect(copy.exams.foldExamText(text)).toBe(folded)
    })

    it.each(rules.examTitles.exam)("reads %j as an exam", (title) => {
      expect(copy.exams.hasExamKeyword(title)).toBe(true)
    })

    it.each(rules.examTitles.notExam)(
      "does not read %j as an exam",
      (title) => {
        expect(copy.exams.hasExamKeyword(title)).toBe(false)
      },
    )

    it.each(rules.examTypes)("reads the type $type", ({ type, isExam }) => {
      expect(copy.exams.isExamType(type)).toBe(isExam)
    })

    it("names the type of an exam", () => {
      expect(copy.exams.EXAM_EVENT_TYPE).toBe("exam")
    })

    it.each(rules.examStatuses)("resolves $name", (example) => {
      const event = example.event as Exams.ExamSignals
      const lookup = copy.exams.toExamOverridesLookup(example.overrides)
      for (const overrides of [example.overrides, lookup]) {
        expect(copy.exams.resolveExamStatus(event, overrides)).toMatchObject(
          example.expected,
        )
        expect(copy.exams.isExamEvent(event, overrides)).toBe(
          example.expected.isExam,
        )
      }
    })

    it.each(rules.examLookups)("finds $title $examRule", (example) => {
      expect(
        copy.exams.getSubjectExamOverride(example.overrides, example.title),
      ).toBe(example.examRule)
    })

    it.each(rules.examChanges)("applies $change $args", (example) => {
      const [value = "", uidToClear] = example.args
      const change = copy.exams[changeNamed(example.change)]
      expect(change(example.before, value, uidToClear)).toEqual(example.after)
    })

    it("starts without a mark", () => {
      expect(copy.exams.emptyExamOverrides()).toEqual(NO_MARKS)
      expect(copy.exams.EMPTY_EXAM_OVERRIDES).toEqual(NO_MARKS)
    })

    it("looks marks up in sets, and keeps a lookup as it is", () => {
      const lookup = copy.exams.toExamOverridesLookup({
        forcedUids: ["a"],
        dismissedUids: ["b"],
        forcedSubjects: ["c"],
        dismissedSubjects: ["d"],
      })
      expect(lookup).toEqual({
        forcedUids: new Set(["a"]),
        dismissedUids: new Set(["b"]),
        forcedSubjects: new Set(["c"]),
        dismissedSubjects: new Set(["d"]),
      })
      expect(copy.exams.toExamOverridesLookup(lookup)).toBe(lookup)
    })
  })
}
