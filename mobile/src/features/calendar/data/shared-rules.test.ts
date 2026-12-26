/** @jest-environment ./jest/node-environment.js */

import rules from "@timecalendar/client-core/examples/rules.json"
import {
  type ExamOverridesSet,
  type ExamSignals,
  foldExamText,
  getSubjectExamOverride,
  isExamType,
  resolveExamStatus,
} from "@timecalendar/client-core/exams"
import { getStoredLength } from "@timecalendar/client-core/limits"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import { calendarEvents, db } from "@/db"
import { setClassExam, setSubjectExam } from "@/features/class-marks/data"
import {
  buildSubjectList,
  buildSubjectOverride,
} from "@/features/subject-customization/data"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { marksOfToday } from "@/test-support/class-marks-database"
import { syncedRow } from "@/test-support/search-fixtures"
import { classRow, insertCalendars } from "@/test-support/task-database"

import { decodeSyncedEventRows } from "./event-decoder"
import { isExamCalendarEvent } from "./exam-detection"

// The table of examples the website passes too (client-core/examples), run
// through the phone's own rows, storage and screens' models.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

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

type Change = (value: string, uid?: string) => unknown

const CHANGES: Readonly<Record<string, Change>> = {
  withForcedExamUid: (uid) => setClassExam(uid, "forced"),
  withDismissedExamUid: (uid) => setClassExam(uid, "dismissed"),
  withClearedExamUid: (uid) => setClassExam(uid, null),
  withForcedExamSubject: (title, uid) =>
    setSubjectExam(normalizeSubjectKey(title), "forced", uid),
  withDismissedExamSubject: (title, uid) =>
    setSubjectExam(normalizeSubjectKey(title), "dismissed", uid),
  withClearedExamSubject: (title, uid) =>
    setSubjectExam(normalizeSubjectKey(title), null, uid),
}

async function storeMarks(marks: ExamOverridesSet): Promise<void> {
  clearAppDatabase(await migrateAppDatabase())
  insertCalendars("cal-1")
  db.insert(calendarEvents)
    .values(["a", "b"].map((uid) => classRow({ uid, title: `Class ${uid}` })))
    .run()
  for (const uid of marks.forcedUids) setClassExam(uid, "forced")
  for (const uid of marks.dismissedUids) setClassExam(uid, "dismissed")
  for (const title of marks.forcedSubjects)
    setSubjectExam(normalizeSubjectKey(title), "forced")
  for (const title of marks.dismissedSubjects)
    setSubjectExam(normalizeSubjectKey(title), "dismissed")
}

const sorted = (marks: ExamOverridesSet) =>
  Object.fromEntries(
    Object.entries(marks).map(([name, list]) => [name, list.toSorted()]),
  )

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

  it.each(rules.storedTexts)("counts $value as it is stored", (example) => {
    expect(getStoredLength(example.value)).toBe(example.length)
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

  it.each(rules.examChanges)("stores $change $args", async (example) => {
    const change = CHANGES[example.change]
    const [value = "", uid] = example.args
    if (change === undefined) throw new Error(`Unknown ${example.change}`)
    await storeMarks(example.before)
    change(value, uid)
    expect(marksOfToday()).toMatchObject(sorted(example.after))
  })
})
