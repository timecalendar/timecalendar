import {
  type ClassMarkRecord,
  copyClass,
  findClass,
  getClassMarkKey,
  getIdOnlyMarkKey,
  indexTimetable,
  matchClassMarks,
  type SavedClass,
  type TimetableClass,
} from "@timecalendar/client-core/classes"
import examples from "@timecalendar/client-core/examples/classes.json"

// The table of examples the website passes too (client-core/examples): the
// phone must find a class again, and name its record, exactly like the website.

const classes: Readonly<Record<string, TimetableClass>> = examples.classes

/** The example names the calendars when one shows no class, or is removed. */
function openTimetable(
  names: readonly string[],
  { calendars }: { calendars?: string[] | undefined } = {},
) {
  const events = names.map((name) => {
    const event = classes[name]
    if (event === undefined) throw new Error(`Unknown class ${name}`)
    return event
  })
  const ids = calendars ?? events.map(({ calendarId }) => calendarId ?? "")
  const saved = ids.filter((id) => id !== "").map((id) => ({ id }))
  return { events, timetable: indexTimetable(events, saved) }
}

function copyFirst(names: readonly string[]) {
  const { events, timetable } = openTimetable(names)
  const [event] = events
  if (event === undefined) throw new Error("No class to copy")
  return copyClass(event, timetable)
}

function find(
  saved: SavedClass | null,
  names: readonly string[],
  example?: { calendars?: string[] | undefined },
) {
  const { events, timetable } = openTimetable(names, example)
  const match = findClass(saved, timetable)
  return (
    match && {
      rule: match.rule,
      found: match.events.map((event) => events.indexOf(event)),
    }
  )
}

describe("the phone finds a class again like the website", () => {
  it.each(examples.fingerprints)("gives a key to $name", (example) => {
    expect(getClassMarkKey(example)).toBe(example.key)
  })

  it.each(examples.idOnlyKeys)("gives a key to the id $uid", (example) => {
    expect(getIdOnlyMarkKey(example.uid)).toBe(example.key)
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
    expect(find(example.copy as SavedClass | null, example.timetable)).toEqual(
      example.expected,
    )
  })

  it.each(examples.marks)("finds marks: $name", (example) => {
    const { events, timetable } = openTimetable(example.timetable, example)
    const { marked, marksOf, notFound } = matchClassMarks(
      example.records as ClassMarkRecord[],
      timetable,
    )
    expect(marked).toHaveLength(example.expected.marked.length)
    for (const { found, records, ...fields } of example.expected.marked) {
      for (const rank of found) {
        const event = events[rank]
        const marks = event && marksOf(event)
        expect(marks).toMatchObject(fields)
        expect(marks?.records.map(({ key }) => key)).toEqual(records)
        expect(marks?.events.map((one) => events.indexOf(one))).toEqual(found)
      }
    }
    expect(new Set(notFound.map(({ key }) => key))).toEqual(
      new Set(example.expected.notFound),
    )
  })
})
