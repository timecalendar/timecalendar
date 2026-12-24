import rules from "@timecalendar/client-core/examples/rules.json"
import {
  type ExamOverridesSet,
  type ExamSignals,
  foldExamText,
  getSubjectExamOverride,
  isExamType,
  resolveExamStatus,
} from "@timecalendar/client-core/exams"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import {
  buildSubjectList,
  buildSubjectOverride,
} from "@/features/subject-customization/data"
import { syncedRow } from "@/test-support/search-fixtures"

import { decodeSyncedEventRows } from "./event-decoder"
import { isExamCalendarEvent } from "./exam-detection"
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

// The table of examples the website passes too (client-core/examples), run
// through the phone's own rows, storage and screens' models.

const NOW = new Date("2026-12-11T08:00:00.000Z")

function shownAsExam(title: string): boolean {
  const [event] = decodeSyncedEventRows([
    syncedRow({ uid: "ev-1", title }),
  ]).accepted
  if (event === undefined) throw new Error("The phone dropped the class")
  return isExamCalendarEvent(event, new Set())
}

const styled = (style: { customTitle?: string; note?: string }) =>
  buildSubjectOverride({ rawTitle: "X", emoji: "📚", ...style }, NOW)

const CHANGES: Readonly<Record<string, (value: string, uid?: string) => void>> =
  {
    withForcedExamUid: markExamByUid,
    withDismissedExamUid: dismissExamByUid,
    withClearedExamUid: clearExamByUid,
    withForcedExamSubject: (title, uid) =>
      markExamBySubject(normalizeSubjectKey(title), uid),
    withDismissedExamSubject: (title, uid) =>
      dismissExamBySubject(normalizeSubjectKey(title), uid),
    withClearedExamSubject: (title, uid) =>
      clearExamBySubject(normalizeSubjectKey(title), uid),
  }

describe("the phone follows the shared rules", () => {
  it.each(rules.examTitles.exam)("shows %j as an exam", (title) => {
    expect(shownAsExam(title)).toBe(true)
  })

  it.each(rules.examTitles.notExam)("shows %j as a class", (title) => {
    expect(shownAsExam(title)).toBe(false)
  })

  it.each(rules.subjectKeys)("files $title under $key", ({ title, key }) => {
    const subjects = buildSubjectList(
      [{ title, color: "#1E88E5", occurrences: 1 }],
      [],
    )
    expect(subjects.map((subject) => subject.key)).toEqual(key ? [key] : [])
    expect(
      buildSubjectOverride({ rawTitle: title, note: "n" }, NOW)
        ?.normalizedKey ?? "",
    ).toBe(key)
  })

  it.each(rules.texts)("saves the $field $value", (example) => {
    const saved =
      example.field === "note"
        ? styled({ note: example.value })?.note
        : styled({ customTitle: example.value })?.customTitle
    expect(saved ?? null).toBe(example.cleaned)
  })

  it.each(rules.colors)("saves the color $value", ({ value, color }) => {
    const saved = buildSubjectOverride(
      { rawTitle: "X", emoji: "📚", customColor: value },
      NOW,
    )
    expect(saved?.customColor ?? null).toBe(color)
  })

  it.each(rules.foldedTexts)("folds $text", ({ text, folded }) => {
    expect(foldExamText(text)).toBe(folded)
  })

  it.each(rules.examTypes)("reads the type $type", ({ type, isExam }) => {
    expect(isExamType(type)).toBe(isExam)
  })

  it.each(rules.examStatuses)("resolves $name", (example) => {
    expect(
      resolveExamStatus(example.event as ExamSignals, example.overrides),
    ).toMatchObject(example.expected)
  })

  it.each(rules.examLookups)("finds $title $examRule", (example) => {
    expect(
      getSubjectExamOverride(
        example.overrides,
        normalizeSubjectKey(example.title),
      ),
    ).toBe(example.examRule)
  })

  it.each(rules.examChanges)("stores $change $args", (example) => {
    const change = CHANGES[example.change]
    const [value = "", uid] = example.args
    if (change === undefined) throw new Error(`Unknown ${example.change}`)
    restoreExamOverrides(example.before)
    change(value, uid)
    expect(getExamOverrides()).toEqual(example.after satisfies ExamOverridesSet)
  })
})
