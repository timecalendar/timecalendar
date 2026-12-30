import { describe, expect, it } from "vitest"
import rules from "../examples/rules.json"
import * as exams from "../src/exams"
import {
  SUBJECT_NOTE_MAX_LENGTH,
  SUBJECT_TITLE_MAX_LENGTH,
} from "../src/limits"
import {
  cleanText,
  normalizeHexColor,
  normalizeSubjectKey,
} from "../src/subjects"

type Change = (
  set: exams.ExamOverridesSet,
  value: string,
  uidToClear?: string,
) => exams.ExamOverridesSet

/** The examples name a subject by its title, the package takes its key. */
const CHANGES: Readonly<Record<string, Change>> = {
  withForcedExamUid: exams.withForcedExamUid,
  withDismissedExamUid: exams.withDismissedExamUid,
  withClearedExamUid: exams.withClearedExamUid,
  withForcedExamSubject: (set, title, uid) =>
    exams.withForcedExamSubject(set, normalizeSubjectKey(title), uid),
  withDismissedExamSubject: (set, title, uid) =>
    exams.withDismissedExamSubject(set, normalizeSubjectKey(title), uid),
  withClearedExamSubject: (set, title, uid) =>
    exams.withClearedExamSubject(set, normalizeSubjectKey(title), uid),
}

const NO_MARKS = {
  forcedUids: [],
  dismissedUids: [],
  forcedSubjects: [],
  dismissedSubjects: [],
}

describe("the shared rules", () => {
  it.each(rules.subjectKeys)("gives $title the key $key", (example) => {
    expect(normalizeSubjectKey(example.title)).toBe(example.key)
  })

  it("gives a missing title the empty key", () => {
    expect(normalizeSubjectKey(undefined)).toBe("")
  })

  it.each(rules.texts)("cleans the $field $value", (example) => {
    const maxLength =
      example.field === "note"
        ? SUBJECT_NOTE_MAX_LENGTH
        : SUBJECT_TITLE_MAX_LENGTH
    expect(cleanText(example.value, maxLength) ?? null).toBe(example.cleaned)
  })

  it.each(rules.colors)("reads the color $value", (example) => {
    expect(normalizeHexColor(example.value) ?? null).toBe(example.color)
  })

  it.each(rules.foldedTexts)("folds $text", ({ text, folded }) => {
    expect(exams.foldExamText(text)).toBe(folded)
  })

  it.each(rules.examTitles.exam)("reads %j as an exam", (title) => {
    expect(exams.hasExamKeyword(title)).toBe(true)
  })

  it.each(rules.examTitles.notExam)("does not read %j as an exam", (title) => {
    expect(exams.hasExamKeyword(title)).toBe(false)
  })

  it.each(rules.examTypes)("reads the type $type", ({ type, isExam }) => {
    expect(exams.isExamType(type)).toBe(isExam)
  })

  it("names the type of an exam", () => {
    expect(exams.EXAM_EVENT_TYPE).toBe("exam")
  })

  it.each(rules.examStatuses)("resolves $name", (example) => {
    const event = example.event as exams.ExamSignals
    const lookup = exams.toExamOverridesLookup(example.overrides)
    for (const overrides of [example.overrides, lookup]) {
      expect(exams.resolveExamStatus(event, overrides)).toMatchObject(
        example.expected,
      )
      expect(exams.isExamEvent(event, overrides)).toBe(example.expected.isExam)
    }
  })

  it.each(rules.examLookups)("finds $title $examRule", (example) => {
    expect(
      exams.getSubjectExamOverride(
        example.overrides,
        normalizeSubjectKey(example.title),
      ),
    ).toBe(example.examRule)
  })

  it.each(rules.examChanges)("applies $change $args", (example) => {
    const change = CHANGES[example.change]
    const [value = "", uidToClear] = example.args
    if (!change) throw new Error(`Unknown change ${example.change}`)
    expect(change(example.before, value, uidToClear)).toEqual(example.after)
  })

  it("starts without a mark", () => {
    expect(exams.emptyExamOverrides()).toEqual(NO_MARKS)
    expect(exams.EMPTY_EXAM_OVERRIDES).toEqual(NO_MARKS)
  })

  it("looks marks up in sets, and keeps a lookup as it is", () => {
    const lookup = exams.toExamOverridesLookup({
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
    expect(exams.toExamOverridesLookup(lookup)).toBe(lookup)
  })

  it("reflects mutations to a raw ExamOverridesSet without stale caching", () => {
    const overrides = exams.emptyExamOverrides()
    const event: exams.ExamSignals = {
      uid: "ev-1",
      source: "synced",
      type: "class",
      title: "Algèbre",
      tags: [],
    }
    expect(exams.isExamEvent(event, overrides)).toBe(false)
    overrides.forcedUids.push("ev-1")
    expect(exams.isExamEvent(event, overrides)).toBe(true)
    expect(exams.resolveExamStatus(event, overrides).source).toBe(
      "manual-occurrence",
    )
    overrides.forcedUids = []
    expect(exams.isExamEvent(event, overrides)).toBe(false)
  })
})
