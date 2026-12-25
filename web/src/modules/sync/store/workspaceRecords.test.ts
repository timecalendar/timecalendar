import type { ItemTable } from "../../calendar/store/workspaceRows"
import { describe, expect, it } from "vitest"
import { type JsonFields, recordKey, type RecordRow } from "./accountRows"
import { translationOf } from "./workspaceRecords"

const EVENT = "11111111-1111-4111-8111-111111111111"
const COPY = {
  uid: "class-1",
  title: "Réseaux",
  start: "2026-10-12T06:00:00Z",
  end: "2026-10-12T08:00:00Z",
  calendars: ["a"],
}

const recordOf = (
  kind: string,
  record: string,
  fields: object,
  local?: RecordRow["local"],
): RecordRow => ({
  kind,
  record,
  key: recordKey({ kind, record }),
  fields: fields as JsonFields,
  ...(local && { local }),
})

const shown = (table: ItemTable, row: RecordRow) =>
  translationOf(table).toRow(row)

/** What the account gets when a screen saves what it was shown. */
const sentBack = (table: ItemTable, row: RecordRow) =>
  translationOf(table).toAccount({ ...shown(table, row) }).fields

describe("an exam mark", () => {
  it.each([
    ["yes", "forced"],
    ["no", "dismissed"],
    [null, null],
  ])("is %s in the account and %s here", (exam, mark) => {
    const subject = recordOf("subject", "réseaux", {
      rawTitle: "Réseaux",
      exam,
    })
    const classMark = recordOf(
      "classMark",
      "mark-1",
      { exam },
      { uid: "class-1" },
    )
    const event = recordOf("personalEvent", EVENT, { title: "Oral", exam })
    expect(shown("subjects", subject)).toMatchObject({ exam: mark })
    expect(shown("personalEvents", event)).toMatchObject({ exam: mark })
    expect(sentBack("personalEvents", event)).toEqual(event.fields)
    expect(shown("classMarks", classMark)).toEqual({
      key: "mark-1",
      uid: "class-1",
      exam: mark,
    })
    expect(sentBack("subjects", subject)).toEqual(subject.fields)
    expect(sentBack("classMarks", classMark)).toEqual(classMark.fields)
  })

  it("is not set when it never was", () => {
    const subject = recordOf("subject", "réseaux", { rawTitle: "Réseaux" })
    expect(shown("subjects", subject)).not.toHaveProperty("exam")
  })

  it("has the id of its class, from the copy that the account keeps", () => {
    const mark = recordOf("classMark", "mark-1", { exam: "yes", class: COPY })
    expect(shown("classMarks", mark)).toMatchObject({ uid: "class-1" })
    expect(sentBack("classMarks", mark)).toEqual(mark.fields)
  })
})

describe("a subject", () => {
  it("keeps the key it was saved under, never computed again", () => {
    const fields = { rawTitle: "Réseaux" }
    const local = { key: "an-older-key" }
    expect(
      shown("subjects", recordOf("subject", "x", fields, local)),
    ).toMatchObject({ key: "an-older-key" })
  })
})

describe("a personal event", () => {
  it("has one time, with the names of each side", () => {
    const event = recordOf("personalEvent", EVENT, {
      title: "Dentiste",
      color: "#2F6FED",
      time: {
        startsAt: "2026-10-20T13:00:00Z",
        endsAt: "2026-10-20T13:30:00Z",
      },
      location: null,
    })
    expect(shown("personalEvents", event)).toMatchObject({
      id: EVENT,
      time: { start: "2026-10-20T13:00:00Z", end: "2026-10-20T13:30:00Z" },
      location: null,
    })
    expect(sentBack("personalEvents", event)).toEqual(event.fields)
  })
})

describe("a removed date of an event that repeats", () => {
  it("is the same on both sides", () => {
    const fields = { date: { event: EVENT, day: "2026-10-20" }, hidden: true }
    const mark = recordOf("dateMark", "mark-1", fields)
    expect(shown("dateMarks", mark)).toEqual({ id: "mark-1", ...fields })
    expect(sentBack("dateMarks", mark)).toEqual(fields)
  })
})

describe("the owner of a task", () => {
  it.each([
    ["a personal event", { personalEvent: EVENT }, EVENT],
    ["the copy of a class", { class: COPY }, COPY],
    ["a class known by its id alone", { classId: "c-1" }, { classId: "c-1" }],
    [
      "one of a newer version",
      { group: "g-1", since: 3 },
      { group: "g-1", since: 3 },
    ],
  ])("can be %s", (_, owner, here) => {
    const fields = { owner, text: "Lire", done: false, position: "V" }
    const task = recordOf("task", "task-1", fields)
    expect(shown("tasks", task)).toMatchObject({ owner: here })
    expect(sentBack("tasks", task)).toEqual(fields)
  })
})

describe("what this version does not know", () => {
  it.each([
    "calendars",
    "subjects",
    "classMarks",
    "personalEvents",
    "dateMarks",
  ] as const)("goes through the screens untouched, in %s", (table) => {
    const { kind } = translationOf(table)
    const later = { later: { nested: [1, null] } }
    const row = recordOf(kind, "record-1", later)
    expect(shown(table, row)).toMatchObject(later)
    expect(sentBack(table, row)).toMatchObject(later)
  })

  it("never hides the id of an item", () => {
    const row = recordOf("task", "task-1", { id: "another", text: "Lire" })
    expect(shown("tasks", row)).toMatchObject({ id: "task-1" })
  })
})
