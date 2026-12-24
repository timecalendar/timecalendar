import {
  type ClassMarkRecord,
  copyClass,
  findClass,
  matchClassMarks,
} from "@timecalendar/client-core/classes"
import examples from "@timecalendar/client-core/examples/classes.json"
import { describe, expect, it } from "vitest"
import { isShown, openTimetable } from "../testing/exampleTimetable"

// The table of examples of the package, run on the classes as the website holds
// them.

describe("the website finds a class as the shared rules do", () => {
  it.each(
    examples.changes.filter(({ before, after }) =>
      [...before, ...after].every(isShown),
    ),
  )("follows a class: $name", ({ before, after, expected, ...example }) => {
    const past = openTimetable(before)
    const edited = past.eventOf(0)
    if (!edited) throw new Error("The website dropped the class")
    const today = openTimetable(after, example)

    const match = findClass(copyClass(edited, past.timetable), today.timetable)
    expect(match?.rule).toBe(expected?.rule)
    expect(new Set(match?.events)).toEqual(
      new Set(expected?.found.map(today.eventOf)),
    )
  })

  it.each(examples.marks)("finds marks: $name", (example) => {
    const { events, eventOf, timetable } = openTimetable(
      example.timetable,
      example,
    )
    const { marksOf, notFound } = matchClassMarks(
      example.records as ClassMarkRecord[],
      timetable,
    )
    const { marked } = example.expected
    marked.forEach(({ found, records, ...fields }) => {
      for (const rank of found) {
        const event = eventOf(rank)
        const marks = event && marksOf(event)
        expect(marks).toMatchObject(fields)
        expect(marks?.records.map(({ key }) => key)).toEqual(records)
      }
    })
    expect(events.filter((event) => marksOf(event))).toHaveLength(
      marked.flatMap(({ found }) => found).length,
    )
    expect(notFound.map(({ key }) => key)).toEqual(example.expected.notFound)
  })
})
