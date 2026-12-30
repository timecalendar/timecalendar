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
})

describe("exam detection caching and equivalence", () => {
  it("reflects mutations to a raw ExamOverridesSet without stale caching", () => {
    const overrides = exams.emptyExamOverrides()
    const event = (uid: string, title = "Algèbre"): exams.ExamSignals => ({
      uid,
      source: "synced",
      type: "class",
      title,
      tags: [],
    })
    expect(exams.isExamEvent(event("ev-1"), overrides)).toBe(false)
    // Push mutation (length change)
    overrides.forcedUids.push("ev-1")
    expect(exams.isExamEvent(event("ev-1"), overrides)).toBe(true)
    expect(exams.resolveExamStatus(event("ev-1"), overrides).source).toBe(
      "manual-occurrence",
    )
    // In-place same-length element replacement
    overrides.forcedUids[0] = "ev-2"
    expect(exams.isExamEvent(event("ev-1"), overrides)).toBe(false)
    expect(exams.isExamEvent(event("ev-2"), overrides)).toBe(true)
    // Same-length pop + push on multi-element array
    overrides.forcedUids.push("ev-3", "ev-4")
    expect(exams.isExamEvent(event("ev-4"), overrides)).toBe(true)
    overrides.forcedUids.pop()
    overrides.forcedUids.push("ev-5")
    expect(exams.isExamEvent(event("ev-4"), overrides)).toBe(false)
    expect(exams.isExamEvent(event("ev-5"), overrides)).toBe(true)
    // Interior in-place mutation at index 1 of a 4-element array
    overrides.forcedUids = ["ev-a", "ev-b", "ev-c", "ev-d"]
    expect(exams.isExamEvent(event("ev-b"), overrides)).toBe(true)
    expect(exams.resolveExamStatus(event("ev-b"), overrides).source).toBe(
      "manual-occurrence",
    )
    overrides.forcedUids[1] = "ev-x"
    expect(exams.isExamEvent(event("ev-b"), overrides)).toBe(false)
    expect(exams.resolveExamStatus(event("ev-b"), overrides).source).toBe(
      "none",
    )
    expect(exams.isExamEvent(event("ev-x"), overrides)).toBe(true)
    expect(exams.resolveExamStatus(event("ev-x"), overrides).source).toBe(
      "manual-occurrence",
    )
    // Explicit prebuilt lookup works for multi-event callers
    const prebuilt = exams.toExamOverridesLookup(overrides)
    expect(exams.isExamEvent(event("ev-x"), prebuilt)).toBe(true)
    expect(exams.isExamEvent(event("ev-b"), prebuilt)).toBe(false)
    // Subject override in-place mutation
    overrides.forcedSubjects.push(normalizeSubjectKey("Algèbre"))
    expect(exams.isExamEvent(event("ev-9"), overrides)).toBe(true)
    overrides.forcedSubjects[0] = normalizeSubjectKey("Chimie")
    expect(exams.isExamEvent(event("ev-9"), overrides)).toBe(false)
    expect(exams.isExamEvent(event("ev-9", "Chimie"), overrides)).toBe(true)
    // Property reassignment
    overrides.forcedUids = []
    overrides.forcedSubjects = []
    expect(exams.isExamEvent(event("ev-2"), overrides)).toBe(false)
  })

  it("handles huge unique keyword inputs and matches reference folding bit-for-bit", () => {
    const referenceFold = (text: string): string => {
      const ligatures: Record<string, string> = { œ: "oe", æ: "ae" }
      let out = ""
      for (const ch of text.toLowerCase().normalize("NFD")) {
        const cp = ch.codePointAt(0) ?? 0
        if (cp >= 0x0300 && cp <= 0x036f) continue
        out += ligatures[ch] ?? ch
      }
      return out
    }
    const samples = [
      "",
      "Plain ASCII 123!",
      "Contrôle continu d'Œnologie & Æsthetique",
      "Cafe\u0301 - Évaluation finale",
      "Emoji 🎓 \ud800 lone surrogate \udfff end",
      "Examen clinique du patient",
    ]
    for (const s of samples)
      expect(exams.foldExamText(s)).toBe(referenceFold(s))

    // Exceed bounded cache capacity (2048) with 3000 unique strings + huge (>512 char) inputs
    for (let i = 0; i < 3000; i += 1) {
      expect(exams.hasExamKeyword(`Cours unique ${i}`)).toBe(false)
      expect(exams.hasExamKeyword(`Partiel unique ${i}`)).toBe(true)
    }
    const longNonExam = `${"Algorithmique ".repeat(60)}fin`
    const longExam = `${"Algorithmique ".repeat(60)}Examen`
    expect(exams.hasExamKeyword(longNonExam)).toBe(false)
    expect(exams.hasExamKeyword(longExam)).toBe(true)

    // Parity between isExamEvent and resolveExamStatus().isExam across all signal combinations
    const overrides: exams.ExamOverridesSet = {
      forcedUids: ["f-uid"],
      dismissedUids: ["d-uid"],
      forcedSubjects: [normalizeSubjectKey("Maths")],
      dismissedSubjects: [normalizeSubjectKey("Partiel de droit")],
    }
    for (const uid of [undefined, "", "f-uid", "d-uid", "other"]) {
      for (const source of [undefined, "synced", "personal"] as const) {
        for (const type of [undefined, "class", "exam"]) {
          for (const title of ["Maths", "Partiel de droit", "Physique"]) {
            for (const originalTitle of [undefined, title, "DS Algo"]) {
              for (const tags of [[], ["CM"], ["CM", "Examen"]]) {
                const signals: exams.ExamSignals = {
                  uid,
                  source,
                  type,
                  title,
                  originalTitle,
                  tags,
                }
                expect(exams.isExamEvent(signals, overrides)).toBe(
                  exams.resolveExamStatus(signals, overrides).isExam,
                )
              }
            }
          }
        }
      }
    }
  })
})
