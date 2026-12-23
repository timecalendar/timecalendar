import { describe, expect, it } from "vitest"
import examples from "../examples/classes.json"
import type * as Classes from "../src/classes"

const classes: Record<string, Classes.TimetableClass> = examples.classes

/** The classes of a timetable of the table, given by their names. */
const timetableOf = (names: readonly string[]) =>
  names.map((name) => {
    const event = classes[name]
    if (!event) throw new Error(`Unknown class ${name}`)
    return event
  })

type Example = { calendars?: string[] | undefined }

/**
 * The calendars of the student: those of the classes, unless the example names
 * them because one of them shows no class, or is removed.
 */
const calendarsOf = (
  { calendars }: Example,
  events: readonly Classes.TimetableClass[],
) =>
  (calendars ?? events.map(({ calendarId }) => calendarId ?? ""))
    .filter((id) => id !== "")
    .map((id) => ({ id }))

type Match = { rule: number; found: number[] } | null

/** The ranks, in the timetable, of the events of a class. */
const ranksOf = <T>(events: readonly T[], timetable: readonly T[]) =>
  events.map((event) => timetable.indexOf(event))

/** Runs the whole table of examples (examples/classes.json). */
export function describeClassExamples(name: string, rules: typeof Classes) {
  const find = (
    saved: Classes.SavedClass | null,
    names: readonly string[],
    example: Example = {},
  ): Match => {
    const events = timetableOf(names)
    const match = rules.findClass(
      saved,
      rules.indexTimetable(events, calendarsOf(example, events)),
    )
    return match && { rule: match.rule, found: ranksOf(match.events, events) }
  }

  const copyFirst = (names: readonly string[]) => {
    const events = timetableOf(names)
    const [event] = events
    if (!event) throw new Error("No class to copy")
    return rules.copyClass(
      event,
      rules.indexTimetable(events, calendarsOf({}, events)),
    )
  }

  describe(name, () => {
    it.each(examples.fingerprints)("gives a key to $name", (example) => {
      expect(rules.getClassMarkKey(example)).toBe(example.key)
    })

    it.each(examples.idOnlyKeys)("gives a key to the id $uid", (example) => {
      expect(rules.getIdOnlyMarkKey(example.uid)).toBe(example.key)
    })

    it.each(examples.copies)("copies a class: $name", (example) => {
      expect(copyFirst(example.timetable)).toEqual(example.copy)
    })

    it.each(examples.changes)("follows a class: $name", (example) => {
      const copy = copyFirst(example.before)
      expect(copy).not.toBeNull()
      expect(find(copy, example.after, example)).toEqual(example.expected)
    })

    it.each(examples.savedCopies)("reads a copy: $name", (example) => {
      const saved = example.copy as Classes.SavedClass | null
      expect(find(saved, example.timetable)).toEqual(example.expected)
    })

    it.each(examples.marks)(
      "finds marks: $name",
      ({ expected, ...example }) => {
        const records = example.records as Classes.ClassMarkRecord[]
        const events = timetableOf(example.timetable)
        const timetable = rules.indexTimetable(
          events,
          calendarsOf(example, events),
        )
        for (const list of [records, records.toReversed()]) {
          const { marked, notFound, marksOf } = rules.matchClassMarks(
            list,
            timetable,
          )
          const shown = marked.map(
            ({ events: found, records: own, hidden, exam }) => ({
              found: ranksOf(found, events),
              records: own.map(({ key }) => key),
              hidden,
              exam,
            }),
          )
          shown.sort((a, b) => (a.found[0] ?? 0) - (b.found[0] ?? 0))
          expect(shown).toEqual(
            expected.marked.map((mark) => ({
              hidden: undefined,
              exam: undefined,
              ...mark,
            })),
          )
          expect(new Set(notFound.map(({ key }) => key))).toEqual(
            new Set(expected.notFound),
          )
          events.forEach((event, rank) => {
            expect(marksOf({ ...event })).toBe(
              marked.find((mark) =>
                ranksOf(mark.events, events).includes(rank),
              ),
            )
          })
        }
      },
    )
  })
}
