import { describe, expect, it } from "vitest"
import rules from "../examples/rules.json"
import type * as Exams from "../src/exams"

const CHANGES = [
  "withForcedExamUid",
  "withDismissedExamUid",
  "withClearedExamUid",
  "withForcedExamSubject",
  "withDismissedExamSubject",
  "withClearedExamSubject",
] as const
export type ExamChange = (typeof CHANGES)[number]

export type ExamDetection = Pick<
  typeof Exams,
  | "findExamKeyword"
  | "foldExamText"
  | "hasExamKeyword"
  | "isExamEvent"
  | "resolveExamStatus"
>
export type ExamChanges = Pick<typeof Exams, ExamChange>

/** One copy of the rules: the package's, or the phone's. */
export type RuleCopy = {
  /** Every function that computes a subject key. */
  subjectKeys: readonly ((title: string | undefined) => string)[]
  cleanTitle: (value: string) => string | undefined
  cleanNote: (value: string) => string | undefined
  cleanColor: (value: string) => string | undefined
  exams: ExamDetection & ExamChanges
}

const changeNamed = (name: string): ExamChange => {
  const change = CHANGES.find((candidate) => candidate === name)
  if (!change) throw new Error(`Unknown change ${name}`)
  return change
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

    it.each(rules.examStatuses)("resolves $name", (example) => {
      const event = example.event as Exams.ExamSignals
      expect(
        copy.exams.resolveExamStatus(event, example.overrides),
      ).toMatchObject(example.expected)
      expect(copy.exams.isExamEvent(event, example.overrides)).toBe(
        example.expected.isExam,
      )
    })

    it.each(rules.examChanges)("applies $change $args", (example) => {
      const [value = "", uidToClear] = example.args
      const change = copy.exams[changeNamed(example.change)]
      expect(change(example.before, value, uidToClear)).toEqual(example.after)
    })
  })
}
