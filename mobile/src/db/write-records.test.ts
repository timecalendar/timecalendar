/** @jest-environment ./jest/node-environment.js */

import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import {
  calendarEvents,
  checklistItems,
  db,
  type DeviceWrite,
  personalEvents,
  type RecordDetails,
  type RecordFields,
  readRecord,
  type StudentEdit,
  subjectOverrides,
  userCalendars,
  writeDeviceData,
  writeStudentEdits,
} from "./index"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
})

const now = new Date("2026-12-24T10:00:00.000Z")
const time = {
  start: "2026-12-25T09:00:00.000Z",
  end: "2026-12-25T10:00:00.000Z",
}
const eventFields = { title: "Révision", color: "#E91E63", time }
const details: RecordDetails["calendar"] = {
  id: "cal-1",
  token: "tok-1",
  schoolName: "ENSEEIHT",
  schoolId: "school-1",
  lastUpdatedAt: "2026-12-01T08:00:00.000Z",
  createdAt: "2026-12-01T08:00:00.000Z",
}

const student = (...edits: StudentEdit[]) => writeStudentEdits(edits, { now })
const device = (...writes: DeviceWrite[]) => writeDeviceData(writes, { now })

const newEvent = (
  record: string,
  fields: Partial<RecordFields["personalEvent"]> = {},
): StudentEdit => ({
  action: "create",
  kind: "personalEvent",
  record,
  fields: { ...eventFields, ...fields },
})
const newTask = (
  record: string,
  fields: Partial<RecordFields["task"]> = {},
): StudentEdit => ({
  action: "create",
  kind: "task",
  record,
  fields: { owner: "pers-1", text: record, done: false, ...fields },
})
const newCalendar = (
  record: string,
  overrides: Partial<RecordDetails["calendar"]> = {},
): StudentEdit => ({
  action: "create",
  kind: "calendar",
  record,
  fields: { name: "L3", visible: true },
  details: { ...details, ...overrides },
})
const changeSubject = (
  fields: Partial<RecordFields["subject"]>,
): StudentEdit => ({
  action: "change",
  kind: "subject",
  record: "inf3042",
  fields,
})

const taskOrder = () =>
  db
    .select()
    .from(checklistItems)
    .all()
    .sort((a, b) => a.order - b.order)
    .map(({ uuid, order }) => [uuid, order])

const failOn = (statement: RegExp) => {
  database.onExecute = (source) => {
    if (statement.test(source)) throw new Error("disk full")
  }
}

describe("what is saved", () => {
  it("creates a personal event, with only the fields that were given", () => {
    const { records } = student(newEvent("pers-1"))
    expect(records).toEqual([{ record: "pers-1", outcome: "saved" }])
    expect(readRecord("personalEvent", "pers-1")).toEqual(eventFields)
    expect(db.select().from(personalEvents).get()).toMatchObject({
      uid: "pers-1",
      startsAt: time.start,
      endsAt: time.end,
      exportedAt: now.toISOString(),
      location: null,
    })
  })

  it("creates a task on a personal event, and one on a class", () => {
    const owner = { uid: "class-1", title: "INF3042", hadTwin: false }
    student(newTask("on-event"), newTask("on-class", { owner, position: "V" }))
    expect(readRecord("task", "on-event")).toEqual({
      owner: "pers-1",
      text: "on-event",
      done: false,
    })
    expect(readRecord("task", "on-class")).toEqual({
      owner,
      text: "on-class",
      done: false,
      position: "V",
    })
    // The lists of today still find it by the id of the class.
    expect(
      db
        .select()
        .from(checklistItems)
        .all()
        .map(({ eventUid }) => eventUid),
    ).toEqual(["pers-1", "class-1"])
  })

  it("creates a calendar under the id of its subscription", () => {
    student(newCalendar("sub-1"))
    expect(readRecord("calendar", "sub-1")).toEqual({
      name: "L3",
      visible: true,
    })
    expect(db.select().from(userCalendars).get()).toMatchObject({
      ...details,
      subscriptionId: "sub-1",
    })
  })

  it("creates a subject and a class mark by changing them", () => {
    student(
      changeSubject({ title: "Algo", exam: "dismissed", hidden: false }),
      {
        action: "change",
        kind: "classMark",
        record: "mark-1",
        fields: { class: { uid: "class-1" }, hidden: true },
        details: { classUid: "class-1" },
      },
    )
    expect(readRecord("subject", "inf3042")).toEqual({
      title: "Algo",
      exam: "dismissed",
      hidden: false,
    })
    expect(readRecord("classMark", "mark-1")).toEqual({
      class: { uid: "class-1" },
      hidden: true,
    })
  })

  it("changes the fields that were given, and no other", () => {
    student(newEvent("pers-1", { location: "B12" }), newEvent("pers-2"))
    const { records } = student({
      action: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { title: "Examen" },
    })
    expect(records).toEqual([{ record: "pers-1", outcome: "saved" }])
    expect(readRecord("personalEvent", "pers-1")).toEqual({
      ...eventFields,
      title: "Examen",
      location: "B12",
    })
    expect(readRecord("personalEvent", "pers-2")).toEqual(eventFields)
  })

  it("does not write an edit that changes nothing", () => {
    student(newEvent("pers-1"), changeSubject({ title: "Algo" }))
    const before = dump(database)
    const later = new Date("2027-01-01T00:00:00.000Z")
    const { records, undo } = writeStudentEdits(
      [
        {
          action: "change",
          kind: "personalEvent",
          record: "pers-1",
          fields: { time: { end: time.end, start: time.start } },
        },
        changeSubject({ title: "Algo" }),
      ],
      { now: later },
    )
    expect(records.map(({ outcome }) => outcome)).toEqual([
      "unchanged",
      "unchanged",
    ])
    expect(undo).toEqual([])
    expect(dump(database)).toEqual(before)
  })

  it("writes one item when the same creation comes twice", () => {
    student(newEvent("pers-1"))
    const { records } = student(newEvent("pers-1"))
    expect(records).toEqual([{ record: "pers-1", outcome: "unchanged" }])
    expect(db.select().from(personalEvents).all()).toHaveLength(1)
  })

  it("restores the same item when a computed id is used twice", () => {
    const restore = newTask("computed-id", { text: "Notes" })
    student(restore)
    student(restore)
    expect(taskOrder()).toEqual([["computed-id", 1]])
  })

  it("never brings back an item that was deleted", () => {
    student(newTask("task-1"))
    student({ action: "delete", kind: "task", record: "task-1" })
    const { records } = student(
      {
        action: "change",
        kind: "task",
        record: "task-1",
        fields: { done: true },
      },
      { action: "delete", kind: "task", record: "task-1" },
    )
    expect(records.map(({ outcome }) => outcome)).toEqual([
      "missing",
      "missing",
    ])
    expect(db.select().from(checklistItems).all()).toEqual([])
  })

  it("writes the class behind a mark once", () => {
    const mark = (uid: string, hidden: boolean): StudentEdit => ({
      action: "change",
      kind: "classMark",
      record: "mark-1",
      fields: { class: { uid }, hidden },
    })
    student(mark("class-1", true))
    student(mark("class-1-renamed", false))
    expect(readRecord("classMark", "mark-1")).toEqual({
      class: { uid: "class-1" },
      hidden: false,
    })
  })

  it("adds the same school calendar again as the subscription already here", () => {
    student(newCalendar("sub-1"))
    const { records } = student(newCalendar("sub-2", { token: "tok-new" }))
    expect(records).toEqual([{ record: "sub-1", outcome: "unchanged" }])
    expect(db.select().from(userCalendars).all()).toMatchObject([
      { id: "cal-1", subscriptionId: "sub-1", token: "tok-new" },
    ])
  })

  it("gives its subscription to a calendar of an older version", () => {
    db.insert(userCalendars)
      .values({ ...details, name: "Mine" })
      .run()
    const { records } = device(newCalendar("sub-1"))
    expect(records[0]?.record).toBe("sub-1")
    expect(db.select().from(userCalendars).all()).toMatchObject([
      { id: "cal-1", subscriptionId: "sub-1" },
    ])
  })
})

describe("never set, and cleared", () => {
  it("tells a field nobody filled from one the student emptied", () => {
    student(changeSubject({ title: "Algo", note: "TD" }))
    student(changeSubject({ note: null }))
    const subject = readRecord("subject", "inf3042")
    expect(subject).toEqual({ title: "Algo", note: null })
    expect(subject).not.toHaveProperty("emoji")

    student(changeSubject({ note: "TP" }))
    expect(readRecord("subject", "inf3042")).toEqual({
      title: "Algo",
      note: "TP",
    })
  })

  it("does not take an empty form field for an edit", () => {
    student(newEvent("pers-1"))
    const { records } = student({
      action: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { location: null, description: null },
    })
    expect(records[0]?.outcome).toBe("unchanged")
    expect(readRecord("personalEvent", "pers-1")).toEqual(eventFields)
  })

  it("records what an account says is cleared", () => {
    device(
      newEvent("pers-1", { location: null }),
      changeSubject({ note: null }),
    )
    expect(readRecord("personalEvent", "pers-1")).toEqual({
      ...eventFields,
      location: null,
    })
    expect(readRecord("subject", "inf3042")).toEqual({ note: null })
  })

  it("does not give out the name it made up for a subject", () => {
    student(changeSubject({ color: "#FF0000" }))
    expect(db.select().from(subjectOverrides).get()?.rawTitle).toBe("inf3042")
    expect(readRecord("subject", "inf3042")).toEqual({ color: "#FF0000" })
    // A real name that is the same as the key is still a name.
    student(changeSubject({ rawTitle: "inf3042" }))
    expect(readRecord("subject", "inf3042")).toEqual({
      rawTitle: "inf3042",
      color: "#FF0000",
    })
  })

  it("treats the empty rows of an older version as never set", () => {
    db.insert(subjectOverrides)
      .values({
        normalizedKey: "inf3042",
        rawTitle: "INF3042",
        note: "TD",
        updatedAt: now.toISOString(),
      })
      .run()
    expect(readRecord("subject", "inf3042")).toEqual({
      rawTitle: "INF3042",
      note: "TD",
    })
  })

  it("refuses to clear what always has a value, an empty id, and an unknown field", () => {
    student(newEvent("pers-1"))
    const change = (record: string, fields: object) => () =>
      student({
        action: "change",
        kind: "personalEvent",
        record,
        fields,
      } as StudentEdit)
    expect(change("pers-1", { title: null })).toThrow(TypeError)
    expect(change("pers-1", { place: "B12" })).toThrow(TypeError)
    expect(change("  ", { title: "A" })).toThrow(TypeError)
    expect(readRecord("personalEvent", "pers-1")).toEqual(eventFields)
  })
})

describe("deleting", () => {
  it("deletes a personal event with its tasks, not those of a class with the same id", () => {
    student(
      newEvent("pers-1"),
      newTask("mine"),
      newTask("other", { owner: "pers-10" }),
      newTask("on-class", { owner: { uid: "pers-1", title: "INF" } }),
    )
    student({ action: "delete", kind: "personalEvent", record: "pers-1" })
    expect(db.select().from(personalEvents).all()).toEqual([])
    expect(
      db
        .select()
        .from(checklistItems)
        .all()
        .map(({ uuid }) => uuid),
    ).toEqual(["other", "on-class"])
  })

  it("deletes a calendar with its classes only", () => {
    student(
      newCalendar("sub-1"),
      newCalendar("sub-2", { id: "cal-2", token: "tok-2" }),
    )
    for (const id of ["cal-1", "cal-2"])
      db.insert(calendarEvents)
        .values({
          uid: `class-of-${id}`,
          title: "INF",
          color: "#1E88E5",
          groupColor: "#1E88E5",
          startsAt: time.start,
          endsAt: time.end,
          exportedAt: time.start,
          allDay: false,
          teachers: "[]",
          tags: "[]",
          type: "cm",
          userCalendarId: id,
        })
        .run()
    student({ action: "delete", kind: "calendar", record: "sub-1" })
    expect(
      db
        .select()
        .from(userCalendars)
        .all()
        .map(({ id }) => id),
    ).toEqual(["cal-2"])
    expect(
      db
        .select()
        .from(calendarEvents)
        .all()
        .map(({ uid }) => uid),
    ).toEqual(["class-of-cal-2"])
  })
})

describe("ids the old app padded with blanks", () => {
  const seedPadded = () => {
    const row = {
      title: "Old",
      color: "#1E88E5",
      startsAt: time.start,
      endsAt: time.end,
      exportedAt: time.start,
    }
    db.insert(personalEvents)
      .values([
        { ...row, uid: "  pers-1 " },
        { ...row, uid: "pers-10" },
      ])
      .run()
    db.insert(checklistItems)
      .values(
        [" pers-1", "pers-1  ", "pers-10"].map((eventUid, index) => ({
          uuid: `task-${index}`,
          eventUid,
          content: "A",
          isChecked: false,
          order: index,
        })),
      )
      .run()
  }
  const owners = () =>
    db
      .select()
      .from(checklistItems)
      .all()
      .map(({ eventUid }) => eventUid)

  it("cleans the event and its tasks when it is changed", () => {
    seedPadded()
    const { records } = student({
      action: "change",
      kind: "personalEvent",
      record: " pers-1  ",
      fields: { title: "New" },
    })
    expect(records).toEqual([{ record: "pers-1", outcome: "saved" }])
    expect(
      db
        .select()
        .from(personalEvents)
        .all()
        .map(({ uid, title }) => [uid, title]),
    ).toEqual([
      ["pers-1", "New"],
      ["pers-10", "Old"],
    ])
    expect(owners()).toEqual(["pers-1", "pers-1", "pers-10"])
  })

  it("keeps one row when a clean one and a padded one both exist", () => {
    seedPadded()
    db.insert(personalEvents)
      .values({
        uid: "pers-1",
        title: "Clean",
        color: "#1E88E5",
        startsAt: time.start,
        endsAt: time.end,
        exportedAt: time.start,
      })
      .run()
    student({
      action: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { location: "B12" },
    })
    expect(db.select().from(personalEvents).all()).toHaveLength(2)
    expect(readRecord("personalEvent", "pers-1")).toMatchObject({
      title: "Clean",
      location: "B12",
    })
  })

  it("deletes the event and its tasks", () => {
    seedPadded()
    student({ action: "delete", kind: "personalEvent", record: "pers-1" })
    expect(
      db
        .select()
        .from(personalEvents)
        .all()
        .map(({ uid }) => uid),
    ).toEqual(["pers-10"])
    expect(owners()).toEqual(["pers-10"])
  })

  it("reads the event and the owner of a task without blanks", () => {
    seedPadded()
    expect(readRecord("personalEvent", "pers-1")?.title).toBe("Old")
    expect(readRecord("task", "task-0")?.owner).toBe("pers-1")
  })
})

describe("the order of tasks", () => {
  it("follows the positions, for the lists that sort on the number", () => {
    student(
      newTask("c", { position: "c" }),
      newTask("a", { position: "a" }),
      newTask("b", { position: "b" }),
    )
    expect(taskOrder()).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ])
    student({
      action: "change",
      kind: "task",
      record: "a",
      fields: { position: "d" },
    })
    expect(taskOrder()).toEqual([
      ["b", 1],
      ["c", 2],
      ["a", 3],
    ])
  })

  it("keeps the tasks of an older version in their order, and adds after them", () => {
    db.insert(checklistItems)
      .values(
        ["second", "first"].map((uuid, index) => ({
          uuid,
          eventUid: "pers-1",
          content: uuid,
          isChecked: false,
          order: 2 - index,
        })),
      )
      .run()
    student(newTask("new"))
    expect(taskOrder()).toEqual([
      ["first", 1],
      ["second", 2],
      ["new", 3],
    ])
  })

  it("does not depend on the case of letters or on the language", () => {
    student(
      newTask("lower", { position: "a" }),
      newTask("upper", { position: "Z" }),
    )
    expect(taskOrder().map(([uuid]) => uuid)).toEqual(["upper", "lower"])
  })
})

describe("taking an edit back", () => {
  const roundTrip = (...edits: StudentEdit[]) => {
    const before = dump(database)
    const { undo } = student(...edits)
    expect(dump(database)).not.toEqual(before)
    student(...undo)
    return { before, after: dump(database), undo }
  }

  it("gives back a changed event", () => {
    student(newEvent("pers-1", { location: "B12" }))
    const { before, after } = roundTrip({
      action: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: {
        title: "Examen",
        location: "C3",
        time: { start: time.end, end: time.end },
      },
    })
    expect(after).toEqual(before)
  })

  it("removes a created item", () => {
    student(newEvent("pers-1"))
    const { before, after } = roundTrip(newTask("task-1"), newEvent("pers-2"))
    expect(after).toEqual(before)
  })

  it("gives back a deleted event with its tasks, in their order", () => {
    student(
      newEvent("pers-1", { location: "B12" }),
      newTask("b", { position: "b" }),
      newTask("a", { position: "a", done: true }),
    )
    student({
      action: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { location: null },
    })
    const { before, after } = roundTrip({
      action: "delete",
      kind: "personalEvent",
      record: "pers-1",
    })
    // The rows come back in another order: compare them by id.
    const byId = (rows: object[]) =>
      rows.map((row) => JSON.stringify(row)).sort()
    expect(after.personal_events).toEqual(before.personal_events)
    expect(byId(after.checklist_items!)).toEqual(byId(before.checklist_items!))
  })

  it("gives back a deleted calendar with what this device knew of it", () => {
    student(newCalendar("sub-1", { unavailableSince: time.start }))
    const { before, after } = roundTrip({
      action: "delete",
      kind: "calendar",
      record: "sub-1",
    })
    expect(after).toEqual(before)
  })

  it("empties a field that had no value, without touching the rest", () => {
    student(changeSubject({ title: "Algo" }))
    const { undo } = student(changeSubject({ note: "TD" }))
    student(changeSubject({ title: "Later" }))
    student(...undo)
    expect(readRecord("subject", "inf3042")).toEqual({
      title: "Later",
      note: null,
    })
  })

  it("takes several edits of one item back to the first value", () => {
    student(newEvent("pers-1"))
    const rename = (title: string): StudentEdit => ({
      action: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { title },
    })
    const { before, after } = roundTrip(rename("A"), rename("B"))
    expect(after).toEqual(before)
  })
})

describe("all or nothing", () => {
  it.each([
    ["the student", writeStudentEdits],
    ["the device", writeDeviceData],
  ])("undoes the first write of %s when the second fails", (_, write) => {
    student(newEvent("pers-1"))
    const before = dump(database)
    let firstWasWritten = false
    database.onExecute = (source) => {
      if (/^insert into "checklist_items"/iu.test(source)) {
        firstWasWritten =
          database.sqlite
            .prepare("SELECT count(*) AS n FROM personal_events")
            .get()?.n === 2
        throw new Error("disk full")
      }
    }
    expect(() => write([newEvent("pers-2"), newTask("task-1")])).toThrow(
      "disk full",
    )
    database.onExecute = undefined
    expect(firstWasWritten).toBe(true)
    expect(dump(database)).toEqual(before)
    // The database is not left inside a transaction.
    expect(student(newEvent("pers-2")).records[0]?.outcome).toBe("saved")
  })

  it("keeps the tasks when their event cannot be deleted", () => {
    student(newEvent("pers-1"), newTask("task-1"))
    const before = dump(database)
    failOn(/^delete from "personal_events"/iu)
    expect(() =>
      student({ action: "delete", kind: "personalEvent", record: "pers-1" }),
    ).toThrow("disk full")
    expect(dump(database)).toEqual(before)
  })

  it("joins the transaction of the caller, and leaves with it", () => {
    expect(() =>
      db.transaction((tx) => {
        writeStudentEdits([newEvent("pers-1")], { tx })
        expect(readRecord("personalEvent", "pers-1", { tx })).toEqual(
          eventFields,
        )
        throw new Error("caller failed")
      }),
    ).toThrow("caller failed")
    expect(readRecord("personalEvent", "pers-1")).toBeUndefined()
  })
})

describe("what the server says about a calendar", () => {
  const describe_ = (
    values: Extract<DeviceWrite, { action: "describeCalendar" }>["details"],
    calendarId = "cal-1",
  ) => device({ action: "describeCalendar", calendarId, details: values })

  it("fills its columns, and leaves the student's choices", () => {
    student(newCalendar("sub-1"))
    student({
      action: "change",
      kind: "calendar",
      record: "sub-1",
      fields: { visible: false, color: "#FF0000" },
    })
    const { records } = describe_({
      sharedName: "L3 Informatique",
      unavailableSince: time.start,
    })
    expect(records).toEqual([{ record: "cal-1", outcome: "saved" }])
    expect(db.select().from(userCalendars).get()).toMatchObject({
      name: "L3 Informatique",
      visible: false,
      color: "#FF0000",
      unavailableSince: time.start,
      token: "tok-1",
    })
    describe_({ unavailableSince: null })
    expect(db.select().from(userCalendars).get()?.unavailableSince).toBeNull()
  })

  it("never adds a calendar", () => {
    expect(describe_({ sharedName: "L3" }, "missing").records).toEqual([
      { record: "missing", outcome: "missing" },
    ])
    expect(db.select().from(userCalendars).all()).toEqual([])
  })
})

it("empties everything, then fills it, in one call", () => {
  student(newEvent("pers-1"), newTask("task-1"), changeSubject({ note: "A" }))
  device({ action: "empty" }, newEvent("demo-1"))
  expect(
    Object.entries(dump(database))
      .filter(([, rows]) => rows.length > 0)
      .map(([table, rows]) => [table, rows.length]),
  ).toEqual([["personal_events", 1]])
})
