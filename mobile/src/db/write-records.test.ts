/** @jest-environment ./jest/node-environment.js */

import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import {
  calendarEvents,
  type CalendarOnServer,
  checklistItems,
  db,
  type DeviceWrite,
  personalEvents,
  type RecordFields,
  readRecord,
  type StudentEdit,
  subjectOverrides,
  syncUnknown,
  type Transaction,
  userCalendars,
  writeDeviceData,
  writeStudentEdits,
} from "./index"
import { createRecordWriter } from "./write-records"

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
  startsAt: "2026-12-25T09:00:00.000Z",
  endsAt: "2026-12-25T10:00:00.000Z",
}
const eventFields = { title: "Révision", color: "#E91E63", time }
const onServer: CalendarOnServer = {
  id: "cal-1",
  token: "tok-1",
  name: "L3 Info",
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
  do: "create",
  kind: "personalEvent",
  record,
  fields: { ...eventFields, ...fields },
})
const newTask = (
  record: string,
  fields: Partial<RecordFields["task"]> = {},
): StudentEdit => ({
  do: "create",
  kind: "task",
  record,
  fields: {
    owner: { personalEvent: "pers-1" },
    text: record,
    done: false,
    ...fields,
  },
})
const newCalendar = (
  record: string,
  overrides: Partial<CalendarOnServer> = {},
): StudentEdit => ({
  do: "create",
  kind: "calendar",
  record,
  fields: { name: "L3", visible: true },
  calendar: { ...onServer, ...overrides },
})
const changeSubject = (
  fields: Partial<RecordFields["subject"]>,
): StudentEdit => ({
  do: "change",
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
      startsAt: time.startsAt,
      endsAt: time.endsAt,
      exportedAt: now.toISOString(),
      location: null,
    })
  })

  it("creates a task on a personal event, and one on a class", () => {
    const owner = {
      class: { uid: "class-1", title: "INF3042", hadTwin: false },
    }
    student(
      newTask("on-event"),
      newTask("on-class", { owner, position: "V" }),
      newTask("on-gone-class", { owner: { classId: "old-1" } }),
    )
    expect(readRecord("task", "on-event")).toEqual({
      owner: { personalEvent: "pers-1" },
      text: "on-event",
      done: false,
    })
    expect(readRecord("task", "on-class")).toEqual({
      owner,
      text: "on-class",
      done: false,
      position: "V",
    })
    expect(readRecord("task", "on-gone-class")?.owner).toEqual({
      classId: "old-1",
    })
    // The lists of today still find it by the id of the class.
    expect(
      db
        .select()
        .from(checklistItems)
        .all()
        .map(({ eventUid }) => eventUid),
    ).toEqual(["pers-1", "class-1", "old-1"])
  })

  it("creates a calendar under the id of its subscription", () => {
    student(newCalendar("sub-1"))
    expect(readRecord("calendar", "sub-1")).toEqual({
      name: "L3",
      visible: true,
    })
    expect(db.select().from(userCalendars).get()).toMatchObject({
      ...onServer,
      name: "L3",
      serverName: "L3 Info",
      subscriptionId: "sub-1",
    })
  })

  it("creates a subject and a class mark by changing them", () => {
    student(
      changeSubject({ title: "Algo", exam: "dismissed", hidden: false }),
      {
        do: "change",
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
      do: "change",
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
          do: "change",
          kind: "personalEvent",
          record: "pers-1",
          fields: { time: { endsAt: time.endsAt, startsAt: time.startsAt } },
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
    student({ do: "delete", kind: "task", record: "task-1" })
    const { records } = student(
      {
        do: "change",
        kind: "task",
        record: "task-1",
        fields: { done: true },
      },
      { do: "delete", kind: "task", record: "task-1" },
    )
    expect(records.map(({ outcome }) => outcome)).toEqual([
      "missing",
      "missing",
    ])
    expect(db.select().from(checklistItems).all()).toEqual([])
  })

  it("writes the class behind a mark once", () => {
    const mark = (uid: string, hidden: boolean): StudentEdit => ({
      do: "change",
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
      .values({ ...onServer, name: "Mine" })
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
      do: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { location: null, description: null },
    })
    expect(records[0]?.outcome).toBe("unchanged")
    expect(readRecord("personalEvent", "pers-1")).toEqual(eventFields)
  })

  it("takes an empty one that was compared with the screen for an edit", () => {
    student(newEvent("pers-1"))
    const { records, undo } = student({
      do: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { location: null },
      isCompared: true,
    })
    expect(records[0]?.outcome).toBe("saved")
    const emptied = { ...eventFields, location: null }
    expect(readRecord("personalEvent", "pers-1")).toEqual(emptied)
    // An account can have it already: nothing makes it "never set" again.
    student(...undo)
    expect(readRecord("personalEvent", "pers-1")).toEqual(emptied)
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

  it("does not say a task is not done when nobody said it", () => {
    const task: StudentEdit = {
      do: "create",
      kind: "task",
      record: "task-1",
      fields: { owner: { personalEvent: "pers-1" }, text: "A" },
    }
    const tick: StudentEdit = {
      do: "change",
      kind: "task",
      record: "task-1",
      fields: { done: true },
    }
    student(task)
    expect(db.select().from(checklistItems).get()?.isChecked).toBe(false)
    expect(readRecord("task", "task-1")).toEqual(task.fields)
    const { undo } = student(tick)
    expect(readRecord("task", "task-1")?.done).toBe(true)
    student(...undo)
    expect(readRecord("task", "task-1")?.done).toBe(false)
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
        do: "change",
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

describe("a date of a series", () => {
  const date = { event: "pers-1", day: "2027-01-18" }
  const mark = (fields: Partial<RecordFields["dateMark"]>): StudentEdit => ({
    do: "change",
    kind: "dateMark",
    record: "mark-1",
    fields,
  })

  it("is hidden by its first mark, and shown again by the undo", () => {
    const { records, undo } = student(mark({ date, hidden: true }))
    expect(records).toEqual([{ record: "mark-1", outcome: "saved" }])
    expect(readRecord("dateMark", "mark-1")).toEqual({ date, hidden: true })
    student(...undo)
    expect(readRecord("dateMark", "mark-1")).toEqual({ date, hidden: false })
  })

  it("keeps its name, which its id comes from", () => {
    student(mark({ date, hidden: true }))
    const other = { event: "pers-1", day: "2027-01-25" }
    student(mark({ date: other, hidden: false }))
    expect(readRecord("dateMark", "mark-1")).toEqual({ date, hidden: false })
  })

  it("is not marked without its name", () => {
    expect(student(mark({ hidden: true })).records).toEqual([
      { record: "mark-1", outcome: "missing" },
    ])
    expect(dump(database).date_marks).toEqual([])
  })

  it("keeps a rule of a later version as it is, and an emptied one emptied", () => {
    const later = { unit: "moon", every: 1 } as unknown
    const repeat = later as RecordFields["personalEvent"]["repeat"]
    student(newEvent("pers-1", { repeat }))
    expect(readRecord("personalEvent", "pers-1")).toMatchObject({ repeat })
    const { undo } = student({
      do: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { repeat: null },
    })
    expect(readRecord("personalEvent", "pers-1")).toMatchObject({
      repeat: null,
    })
    expect(dump(database).personal_events).toMatchObject([{ repeat: null }])
    student(...undo)
    expect(readRecord("personalEvent", "pers-1")).toMatchObject({ repeat })
  })
})

describe("deleting", () => {
  it("deletes a personal event with its tasks, not those of a class with the same id", () => {
    student(
      newEvent("pers-1"),
      newTask("mine"),
      newTask("other", { owner: { personalEvent: "pers-10" } }),
      newTask("on-class", {
        owner: { class: { uid: "pers-1", title: "INF" } },
      }),
      newTask("on-gone-class", { owner: { classId: "pers-1" } }),
    )
    student({ do: "delete", kind: "personalEvent", record: "pers-1" })
    expect(db.select().from(personalEvents).all()).toEqual([])
    expect(
      db
        .select()
        .from(checklistItems)
        .all()
        .map(({ uuid }) => uuid),
    ).toEqual(["other", "on-class", "on-gone-class"])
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
          startsAt: time.startsAt,
          endsAt: time.endsAt,
          exportedAt: time.startsAt,
          allDay: false,
          teachers: "[]",
          tags: "[]",
          type: "cm",
          userCalendarId: id,
        })
        .run()
    student({ do: "delete", kind: "calendar", record: "sub-1" })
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
      startsAt: time.startsAt,
      endsAt: time.endsAt,
      exportedAt: time.startsAt,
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
      do: "change",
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

  it("changes the clean one when a padded one exists too", () => {
    seedPadded()
    db.insert(personalEvents)
      .values({
        uid: "pers-1",
        title: "Clean",
        color: "#1E88E5",
        startsAt: time.startsAt,
        endsAt: time.endsAt,
        exportedAt: time.startsAt,
      })
      .run()
    student({
      do: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { location: "B12" },
    })
    // The padded one has another title: it stays.
    expect(db.select().from(personalEvents).all()).toHaveLength(3)
    expect(readRecord("personalEvent", "pers-1")).toMatchObject({
      title: "Clean",
      location: "B12",
    })
  })

  it("deletes the event and its tasks", () => {
    seedPadded()
    student({ do: "delete", kind: "personalEvent", record: "pers-1" })
    expect(
      db
        .select()
        .from(personalEvents)
        .all()
        .map(({ uid }) => uid),
    ).toEqual(["pers-10"])
    expect(owners()).toEqual(["pers-10"])
  })

  describe("on two events that are not the same", () => {
    const NBSP = "\u00a0"
    const other = {
      uid: `${NBSP}pers-1${NBSP}`,
      title: "Other",
      description: "only here",
      color: "#1E88E5",
      startsAt: time.startsAt,
      endsAt: time.endsAt,
      exportedAt: time.startsAt,
    }
    const events = () =>
      db
        .select()
        .from(personalEvents)
        .all()
        .map(({ uid, title }) => [uid, title])
    const seedBoth = () => {
      seedPadded()
      db.insert(personalEvents).values(other).run()
    }
    const readOther = () =>
      db
        .select()
        .from(personalEvents)
        .all()
        .find(({ uid }) => uid === other.uid)

    it("changes one, and leaves the other as it is", () => {
      seedBoth()
      student({
        do: "change",
        kind: "personalEvent",
        record: "pers-1",
        fields: { title: "New" },
      })
      expect(events()).toEqual([
        ["pers-1", "New"],
        ["pers-10", "Old"],
        [other.uid, "Other"],
      ])
      expect(readOther()).toMatchObject(other)
    })

    it("deletes one, keeps the other with the tasks, and undo adds it again", () => {
      seedBoth()
      const { undo } = student({
        do: "delete",
        kind: "personalEvent",
        record: "pers-1",
      })
      expect(events()).toEqual([
        ["pers-10", "Old"],
        [other.uid, "Other"],
      ])
      // Nothing says which of the two they are on.
      expect(owners()).toHaveLength(3)
      student(...undo)
      expect(events()).toContainEqual(["pers-1", "Old"])
      expect(readOther()).toMatchObject(other)
    })

    it("still removes a double with the same contents", () => {
      seedPadded()
      const { uid: _, ...same } = db.select().from(personalEvents).get()!
      db.insert(personalEvents)
        .values({ ...same, uid: other.uid })
        .run()
      student({ do: "delete", kind: "personalEvent", record: "pers-1" })
      expect(events()).toEqual([["pers-10", "Old"]])
    })
  })

  it("reads the event and the owner of a task without blanks", () => {
    seedPadded()
    expect(readRecord("personalEvent", "pers-1")?.title).toBe("Old")
    expect(readRecord("task", "task-0")?.owner).toEqual({
      personalEvent: "pers-1",
    })
  })
})

it("keeps one list for a class whose id comes with blanks in the same call", () => {
  student(
    newTask("a", { owner: { classId: "math" }, position: "b" }),
    newTask("b", { owner: { classId: " math " }, position: "a" }),
  )
  expect(taskOrder()).toEqual([
    ["b", 1],
    ["a", 2],
  ])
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
      do: "change",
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
      do: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: {
        title: "Examen",
        location: "C3",
        time: { startsAt: time.endsAt, endsAt: time.endsAt },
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
      do: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { location: null },
    })
    const { before, after } = roundTrip({
      do: "delete",
      kind: "personalEvent",
      record: "pers-1",
    })
    // The rows come back in another order: compare them by id.
    const byId = (rows: object[]) =>
      rows.map((row) => JSON.stringify(row)).sort()
    expect(after.personal_events).toEqual(before.personal_events)
    expect(byId(after.checklist_items!)).toEqual(byId(before.checklist_items!))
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
      do: "change",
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
      student({ do: "delete", kind: "personalEvent", record: "pers-1" }),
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
  const calendarRow = () => db.select().from(userCalendars).get()
  const describe_ = (
    values: Omit<
      Extract<DeviceWrite, { do: "describeCalendar" }>,
      "calendarId" | "do"
    >,
    calendarId = "cal-1",
  ) => device({ do: "describeCalendar", calendarId, ...values })
  const change = (
    record: string,
    calendar: CalendarOnServer | null,
  ): StudentEdit => ({
    do: "change",
    kind: "calendar",
    record,
    fields: {},
    calendar,
  })
  const addClass = (uid: string, userCalendarId: string) =>
    db
      .insert(calendarEvents)
      .values({
        uid,
        title: "INF",
        color: "#1E88E5",
        groupColor: "#1E88E5",
        startsAt: time.startsAt,
        endsAt: time.endsAt,
        exportedAt: time.startsAt,
        allDay: false,
        teachers: "[]",
        tags: "[]",
        type: "cm",
        userCalendarId,
      })
      .run()
  const classes = () =>
    db
      .select()
      .from(calendarEvents)
      .all()
      .map(({ uid, userCalendarId }) => [uid, userCalendarId])

  it("fills its columns, and leaves the student's choices", () => {
    student(newCalendar("sub-1"))
    student({
      do: "change",
      kind: "calendar",
      record: "sub-1",
      fields: { visible: false, color: "#FF0000" },
    })
    const { records } = describe_({
      calendar: { name: "L3 Informatique" },
      unavailableSince: time.startsAt,
    })
    expect(records).toEqual([{ record: "cal-1", outcome: "saved" }])
    expect(calendarRow()).toMatchObject({
      name: "L3",
      serverName: "L3 Informatique",
      visible: false,
      color: "#FF0000",
      unavailableSince: time.startsAt,
      token: "tok-1",
    })
    describe_({ unavailableSince: null })
    expect(calendarRow()?.unavailableSince).toBeNull()
  })

  it("replaces the name the student sees only when asked", () => {
    student(newCalendar("sub-1"))
    describe_({ calendar: { name: "L3 Informatique" }, name: "Shown" })
    expect(calendarRow()).toMatchObject({
      name: "Shown",
      serverName: "L3 Informatique",
    })
  })

  it("never adds a calendar", () => {
    expect(describe_({ name: "L3" }, "missing").records).toEqual([
      { record: "missing", outcome: "missing" },
    ])
    expect(db.select().from(userCalendars).all()).toEqual([])
  })

  it("keeps a calendar that the server no longer has, until it is back", () => {
    student(newCalendar("sub-1"))
    addClass("class-1", "cal-1")
    device(change("sub-1", null))
    expect(calendarRow()).toMatchObject({
      id: "cal-1",
      // Else a refresh could show it as working on this phone alone.
      token: "",
      unavailableSince: now.toISOString(),
    })
    expect(classes()).toEqual([["class-1", "cal-1"]])
    writeDeviceData([change("sub-1", null)], {
      now: new Date("2027-01-01T00:00:00.000Z"),
    })
    expect(calendarRow()?.unavailableSince).toBe(now.toISOString())
    device(change("sub-1", onServer))
    expect(calendarRow()).toMatchObject({
      token: "tok-1",
      unavailableSince: null,
    })
  })

  it("saves a calendar of the account that the server never gave", () => {
    device({
      do: "create",
      kind: "calendar",
      record: "sub-1",
      fields: { name: "L3", visible: true },
      calendar: null,
    })
    expect(readRecord("calendar", "sub-1")).toEqual({
      name: "L3",
      visible: true,
    })
    expect(calendarRow()?.unavailableSince).toBe(now.toISOString())
  })

  it("moves the classes when the server replaced the calendar", () => {
    student(newCalendar("sub-1"))
    addClass("class-1", "cal-1")
    device(change("sub-1", { ...onServer, id: "cal-2" }))
    expect(calendarRow()).toMatchObject({
      id: "cal-2",
      subscriptionId: "sub-1",
    })
    expect(classes()).toEqual([["class-1", "cal-2"]])
  })

  it("takes over the row of another subscription that holds this calendar", () => {
    student(newCalendar("sub-1"), newCalendar("sub-2", { id: "cal-2" }))
    addClass("class-1", "cal-1")
    addClass("class-2", "cal-2")
    // What an account sent for each, and this version does not know.
    const copies = ["sub-1", "sub-2"].map((record) => ({
      kind: "calendar",
      record,
      fields: "{}",
      whole: false,
    }))
    db.insert(syncUnknown).values(copies).run()
    device(change("sub-1", { ...onServer, id: "cal-2" }))
    expect(db.select().from(syncUnknown).all()).toEqual([copies[0]])
    expect(db.select().from(userCalendars).all()).toMatchObject([
      { id: "cal-2", subscriptionId: "sub-1" },
    ])
    expect(classes()).toEqual([["class-2", "cal-2"]])
  })

  describe("when the student adds a missing calendar again", () => {
    const renamed: Partial<RecordFields["calendar"]> = {
      name: "Mon L3",
      visible: false,
      color: "#FF0000",
    }
    const addAgain = (subscription = "sub-1") =>
      student(newCalendar(subscription, { id: "cal-2", token: "tok-2" }))
    beforeEach(() => {
      student(newCalendar("sub-1"))
      student({
        do: "change",
        kind: "calendar",
        record: "sub-1",
        fields: renamed,
      })
      addClass("class-1", "cal-1")
      device(change("sub-1", null))
    })

    it("puts the new one behind the same subscription, and shows it", () => {
      const { records, undo } = addAgain()
      expect(records).toEqual([{ record: "sub-1", outcome: "saved" }])
      // The old calendar no longer exists.
      expect(undo).toEqual([])
      expect(db.select().from(userCalendars).all()).toMatchObject([
        {
          id: "cal-2",
          token: "tok-2",
          subscriptionId: "sub-1",
          unavailableSince: null,
          ...renamed,
          visible: true,
        },
      ])
      expect(classes()).toEqual([["class-1", "cal-2"]])
    })

    it("keeps one row when another subscription has that calendar", () => {
      student(newCalendar("sub-2", { id: "cal-2" }))
      addAgain()
      expect(db.select().from(userCalendars).all()).toMatchObject([
        { id: "cal-2", subscriptionId: "sub-1", ...renamed, visible: true },
      ])
    })
  })

  it("gives the id of the account to a calendar this device already has", () => {
    student(newCalendar("here"))
    const { records } = device(newCalendar("in-account"))
    expect(records[0]?.record).toBe("in-account")
    expect(db.select().from(userCalendars).all()).toMatchObject([
      { id: "cal-1", subscriptionId: "in-account" },
    ])
  })
})

describe("a row that an older version wrote", () => {
  const olderTask = (
    uuid: string,
    eventUid: string,
    order: number,
    position?: string,
  ) =>
    db
      .insert(checklistItems)
      .values({
        uuid,
        eventUid,
        content: uuid,
        isChecked: false,
        order,
        position,
      })
      .run()
  const remove = (kind: "personalEvent" | "task", record: string) =>
    ({ do: "delete", kind, record }) as const

  it("shows what it changed on a field nobody had set", () => {
    student(
      {
        do: "create",
        kind: "task",
        record: "task-1",
        fields: { owner: { personalEvent: "pers-1" }, text: "A" },
      },
      changeSubject({ note: "TD" }),
    )
    db.update(checklistItems).set({ isChecked: true }).run()
    db.update(subjectOverrides).set({ rawTitle: "INF3042" }).run()
    expect(readRecord("task", "task-1")?.done).toBe(true)
    expect(readRecord("subject", "inf3042")?.rawTitle).toBe("INF3042")

    const { undo } = student(remove("task", "task-1"))
    student(...undo)
    expect(readRecord("task", "task-1")?.done).toBe(true)
  })

  it("does not bring back a state that is no longer true", () => {
    student(newTask("task-1"))
    db.update(checklistItems).set({ isChecked: true }).run()
    student({
      do: "change",
      kind: "task",
      record: "task-1",
      fields: { done: false },
    })
    expect(readRecord("task", "task-1")?.done).toBe(false)
  })

  it("keeps the place of a task that receives a copy of its class", () => {
    olderTask("b", "u", 1)
    olderTask("a", "u", 2)
    student({
      do: "change",
      kind: "task",
      record: "b",
      fields: { owner: { class: { uid: "u", title: "INF" } } },
    })
    expect(taskOrder()).toEqual([
      ["b", 1],
      ["a", 2],
    ])
  })

  it("keeps the tasks of a class when no personal event has its id", () => {
    olderTask("task-1", "u", 1)
    const { records, undo } = student(remove("personalEvent", "u"))
    expect(records).toEqual([{ record: "u", outcome: "missing" }])
    expect(undo).toEqual([])
    expect(taskOrder()).toEqual([["task-1", 1]])
  })

  it("does not take a task for one of a personal event that is not there", () => {
    olderTask("task-1", "u", 1)
    expect(readRecord("task", "task-1")?.owner).toEqual({ classId: "u" })
    student(newEvent("u"))
    expect(readRecord("task", "task-1")?.owner).toEqual({ personalEvent: "u" })
  })

  it.each(["u", "  "])(
    "gives back a task whose owner is an event without an id, beside '%s'",
    (eventUid) => {
      olderTask("task-1", eventUid, 1)
      db.update(checklistItems).set({ owner: '{"personalEvent":"  "}' }).run()
      student(...student(remove("task", "task-1")).undo)
      expect(readRecord("task", "task-1")).toMatchObject({
        text: "task-1",
        owner: { classId: eventUid.trim() },
      })
    },
  )

  it("gives back tasks without a position in the order they had", () => {
    student(newEvent("pers-1"))
    olderTask("z", "pers-1", 4)
    olderTask("a", "pers-1", 7)
    olderTask("m", "pers-1", 9)
    const { undo } = student(remove("personalEvent", "pers-1"))
    student(...undo)
    expect(taskOrder().map(([uuid]) => uuid)).toEqual(["z", "a", "m"])
    student(...student(remove("task", "a")).undo)
    expect(taskOrder()).toEqual([
      ["z", 1],
      ["a", 2],
      ["m", 3],
    ])
  })
})

describe("the list a task leaves", () => {
  it("is numbered again after a deletion and after a move", () => {
    student(
      newTask("a", { position: "a" }),
      newTask("b", { position: "b" }),
      newTask("c", { position: "c" }),
    )
    student({ do: "delete", kind: "task", record: "b" })
    expect(taskOrder()).toEqual([
      ["a", 1],
      ["c", 2],
    ])
    const { undo } = student({
      do: "change",
      kind: "task",
      record: "a",
      fields: { owner: { personalEvent: "pers-2" } },
    })
    const orderOf = (uuid: string) =>
      db
        .select()
        .from(checklistItems)
        .all()
        .find((task) => task.uuid === uuid)?.order
    expect(orderOf("c")).toBe(1)
    student(...undo)
    expect([orderOf("a"), orderOf("c")]).toEqual([1, 2])
  })
})

describe("an emptied mark", () => {
  it("is saved even when nobody had set it", () => {
    student({
      do: "change",
      kind: "classMark",
      record: "closest",
      fields: { class: { uid: "class-1" }, hidden: true },
    })
    student({
      do: "change",
      kind: "classMark",
      record: "closest",
      fields: { exam: null },
    })
    expect(readRecord("classMark", "closest")).toEqual({
      class: { uid: "class-1" },
      hidden: true,
      exam: null,
    })
  })
})

describe("instants", () => {
  it("have one form, for the range queries and for the comparison", () => {
    const at = (startsAt: string, endsAt: string): StudentEdit => ({
      do: "change",
      kind: "personalEvent",
      record: "pers-1",
      fields: { time: { startsAt, endsAt } },
    })
    student(newEvent("pers-1"))
    device(at("2026-10-04T22:00:00Z", "2026-10-05T02:00:00+02:00"))
    expect(db.select().from(personalEvents).get()).toMatchObject({
      startsAt: "2026-10-04T22:00:00.000Z",
      endsAt: "2026-10-05T00:00:00.000Z",
    })
    expect(
      student(at("2026-10-04T22:00:00.000Z", "2026-10-05T00:00:00Z")).records,
    ).toEqual([{ record: "pers-1", outcome: "unchanged" }])
  })
})

describe("a call inside the transaction of the caller", () => {
  it("is undone whole when the caller goes on after its failure", () => {
    database.sqlite.exec(
      `CREATE TRIGGER refuse BEFORE INSERT ON checklist_items BEGIN SELECT RAISE(ABORT, 'refused'); END`,
    )
    try {
      db.transaction((tx) => {
        expect(() =>
          writeStudentEdits([newEvent("pers-1"), newTask("task-1")], { tx }),
        ).toThrow()
        writeStudentEdits([newEvent("pers-2")], { tx })
      })
    } finally {
      database.sqlite.exec("DROP TRIGGER refuse")
    }
    expect(readRecord("personalEvent", "pers-1")).toBeUndefined()
    expect(readRecord("personalEvent", "pers-2")).toEqual(eventFields)
  })

  it("looks first in the transaction of its edits, and writes nothing when it refuses", () => {
    const seen: unknown[] = []
    const check = (tx: Transaction) => {
      writeStudentEdits([newEvent("pers-1")], { tx })
      seen.push(readRecord("personalEvent", "pers-1", { tx }))
      if (seen.length === 1) throw new Error("refused")
    }
    const write = () => writeStudentEdits([newTask("task-1")], { check })
    expect(write).toThrow("refused")
    expect(readRecord("personalEvent", "pers-1")).toBeUndefined()
    expect(readRecord("task", "task-1")).toBeUndefined()
    write()
    expect(seen).toEqual([eventFields, eventFields])
    expect(readRecord("task", "task-1")).toBeDefined()
  })

  it("does not take the database for a transaction", () => {
    // @ts-expect-error A real transaction is needed.
    const asked = () => writeStudentEdits([newEvent("pers-1")], { tx: db })
    expect(asked).toThrow(TypeError)
  })
})

it("does not change the calendar that replaced a removed subscription", () => {
  student(newCalendar("new"))
  const stale: StudentEdit = {
    do: "change",
    kind: "calendar",
    record: "old",
    fields: { name: "Stale" },
    calendar: onServer,
  }
  for (const write of [student, device])
    expect(write(stale).records).toEqual([
      { record: "old", outcome: "missing" },
    ])
  expect(readRecord("calendar", "new")?.name).toBe("L3")
})

it("offers nothing to take back the deletion of a calendar", () => {
  student(newCalendar("sub-1"))
  expect(
    student({ do: "delete", kind: "calendar", record: "sub-1" }).undo,
  ).toEqual([])
})

describe("positions spread by the device", () => {
  it("are saved, and are not taken back with the student's own move", () => {
    student(newTask("a"), newTask("b"), newTask("c"))
    const move = (
      record: string,
      position: string,
      isRepair?: true,
    ): StudentEdit => ({
      do: "change",
      kind: "task",
      record,
      fields: { position },
      isRepair,
    })
    const { undo } = student(
      move("a", "F", true),
      move("b", "V", true),
      move("c", "k", true),
      move("c", "B"),
    )
    expect(taskOrder().map(([uuid]) => uuid)).toEqual(["c", "a", "b"])
    // Only the move, back to the place the repair gave.
    expect(undo).toEqual([
      expect.objectContaining({ record: "c", fields: { position: "k" } }),
    ])
    student(...undo)
    expect(taskOrder().map(([uuid]) => uuid)).toEqual(["a", "b", "c"])
  })
})

describe("an item that the device makes by itself", () => {
  const copyOf = (fields: Partial<RecordFields["personalEvent"]> = {}) =>
    ({
      do: "create",
      kind: "personalEvent",
      record: "pers-1",
      fields: { ...eventFields, ...fields },
      isRepair: true,
    }) satisfies StudentEdit
  const type = (
    fields: Partial<RecordFields["personalEvent"]>,
  ): StudentEdit => ({
    do: "change",
    kind: "personalEvent",
    record: "pers-1",
    fields,
  })

  it("stays when the student takes back what they typed in it", () => {
    const { undo } = student(copyOf(), type({ title: "Autre titre" }))
    expect(undo).toEqual([
      expect.objectContaining({ fields: { title: eventFields.title } }),
    ])
    student(...undo)
    expect(readRecord("personalEvent", "pers-1")).toEqual(eventFields)
  })

  it("only gets the fields that it never had when it is here", () => {
    student(newEvent("pers-1", { description: "À lire" }))
    student(type({ title: "Autre titre", description: null }))
    const { records, undo } = student(
      copyOf({ description: "Copie", location: "Centre" }),
    )
    expect(records).toEqual([{ record: "pers-1", outcome: "saved" }])
    expect(undo).toEqual([])
    expect(readRecord("personalEvent", "pers-1")).toEqual({
      ...eventFields,
      title: "Autre titre",
      description: null,
      location: "Centre",
    })
    expect(student(copyOf({ location: "Copie" })).records).toEqual([
      { record: "pers-1", outcome: "unchanged" },
    ])
  })

  // Without an account, an id may come back. What was typed in the first item is gone.
  it("is made whole under the id of one that was typed in and deleted", () => {
    student(newEvent("pers-1"))
    student(
      type({ title: "Autre titre" }),
      { do: "delete", kind: "personalEvent", record: "pers-1" },
      copyOf(),
    )
    expect(readRecord("personalEvent", "pers-1")).toEqual(eventFields)
  })

  it("keeps the date of the item that it fills", () => {
    const readDate = () =>
      db.select({ at: personalEvents.exportedAt }).from(personalEvents).get()
    student(newEvent("pers-1"))
    const before = readDate()
    const details = { exportedAt: "2020-01-01T00:00:00.000Z" }
    student({ ...copyOf({ location: "Centre" }), details })
    expect(readRecord("personalEvent", "pers-1")?.location).toBe("Centre")
    expect(readDate()).toEqual(before)
  })
})

describe("what an account adds to an edit", () => {
  // The order of the calls, and what each one is given.
  const calls: unknown[] = []
  const { writeStudentEdits: save, writeDeviceData: put } = createRecordWriter(
    db,
    {
      beforeEdit: ({ do: action, record, fields, isRepair }, { tx, rows }) => {
        const count = tx.select().from(personalEvents).all().length
        const ids = rows.map(({ row }) => row.uid ?? row.uuid)
        calls.push([action, record, fields, ids, count, isRepair])
        if (fields.title === "refused") throw new Error("disk full")
      },
    },
  )
  const rename = (title: string): StudentEdit => ({
    do: "change",
    kind: "personalEvent",
    record: "pers-1",
    fields: { title, color: eventFields.color },
  })
  beforeEach(() => calls.splice(0))

  it("is given the fields that change, before the edit is written", () => {
    save([newEvent("pers-1"), rename("New"), rename("New")])
    expect(calls).toEqual([
      ["create", "pers-1", eventFields, [], 0, undefined],
      ["change", "pers-1", { title: "New" }, ["pers-1"], 1, undefined],
    ])
  })

  it("sees the deletion of an event as one edit, with its tasks", () => {
    student(newEvent("pers-1"), newTask("task-1"), newTask("task-2"))
    save([{ do: "delete", kind: "personalEvent", record: "pers-1" }])
    expect(calls).toEqual([
      ["delete", "pers-1", {}, ["pers-1", "task-1", "task-2"], 1, undefined],
    ])
  })

  it("is not called for what the student did not do", () => {
    put([newEvent("pers-1"), rename("New")])
    save([{ do: "delete", kind: "task", record: "gone" }])
    expect(calls).toEqual([])
  })

  it("undoes the edit when it fails", () => {
    student(newEvent("pers-1"))
    expect(() => save([rename("New"), rename("refused")])).toThrow("disk full")
    expect(readRecord("personalEvent", "pers-1")).toEqual(eventFields)
  })
})

describe("taking back a deletion the account already has", () => {
  it("gives a new id to the event and to its tasks, together", () => {
    const { writeStudentEdits: save } = createRecordWriter(db, {
      bringBack: ({ record }) => ({
        record: `${record}-again`,
        isAsBefore: false,
      }),
    })
    save([newEvent("pers-1"), newTask("task-1")], { now })
    const { undo } = save([
      { do: "delete", kind: "personalEvent", record: "pers-1" },
    ])
    const { records, undo: redo } = save(undo)
    expect(records).toEqual([
      { record: "pers-1-again", outcome: "saved" },
      { record: "task-1-again", outcome: "saved" },
    ])
    expect(readRecord("personalEvent", "pers-1")).toBeUndefined()
    expect(readRecord("task", "task-1-again")?.owner).toEqual({
      personalEvent: "pers-1-again",
    })
    save(redo)
    expect(db.select().from(personalEvents).all()).toEqual([])
    expect(db.select().from(checklistItems).all()).toEqual([])
  })

  it("keeps the ids as long as no account received the deletion", () => {
    student(newEvent("pers-1"), newTask("task-1"))
    const { undo } = student({
      do: "delete",
      kind: "personalEvent",
      record: "pers-1",
    })
    expect(student(...undo).records.map(({ record }) => record)).toEqual([
      "pers-1",
      "task-1",
    ])
  })
})

describe("second review", () => {
  const olderTask = (uuid: string, order: number, position?: string) =>
    db
      .insert(checklistItems)
      .values({
        uuid,
        eventUid: "u",
        content: uuid,
        isChecked: false,
        order,
        position,
      })
      .run()

  it("1: an owner given explicitly is stored, also when it was the guess", () => {
    const calls: unknown[] = []
    const { writeStudentEdits: save } = createRecordWriter(db, {
      beforeEdit: ({ fields }) => void calls.push(fields),
    })
    olderTask("task-1", 1)
    const owner = { classId: "u" }
    const setOwner = (fields: { position?: string }): StudentEdit => ({
      do: "change",
      kind: "task",
      record: "task-1",
      fields: { owner, ...fields },
    })
    // Alone it is not an edit, and beside one it is not part of it.
    expect(save([setOwner({})])).toEqual({
      records: [{ record: "task-1", outcome: "unchanged" }],
      undo: [],
    })
    expect(calls).toEqual([])
    expect(db.select().from(checklistItems).get()?.owner).toBe(
      '{"classId":"u"}',
    )
    db.update(checklistItems).set({ owner: null }).run()
    save([setOwner({ position: "a" })])
    expect(calls).toEqual([{ position: "a" }])

    student(newEvent("u"))
    student({ do: "delete", kind: "personalEvent", record: "u" })
    expect(readRecord("task", "task-1")?.owner).toEqual(owner)
  })

  describe("2: taking back a mark", () => {
    const mark = (record: string, fields: object, shown?: object) =>
      ({
        do: "change",
        kind: "classMark",
        record,
        fields,
        shown,
      }) as StudentEdit
    // As `matchClassMarks` reads one field: the closest record that has it.
    const shown = (name: "exam" | "hidden") =>
      ["closest", "older"]
        .map((key) => readRecord("classMark", key) ?? {})
        .find((fields) => name in fields)?.[name]

    it.each([null, "dismissed"] as const)(
      "gives back the exam that the class showed before %p",
      (exam) => {
        student(mark("closest", { class: { uid: "c" }, hidden: true }))
        student(mark("older", { class: { uid: "c" }, exam: "forced" }))
        const { undo } = student(
          mark("closest", { exam }, { exam: shown("exam") }),
          mark("older", { exam }, { exam: shown("exam") }),
        )
        expect(shown("exam")).toBe(exam)
        student(...undo)
        expect(shown("exam")).toBe("forced")
        expect(shown("hidden")).toBe(true)
      },
    )

    it("leaves a class without a mark when it showed none", () => {
      const { undo } = student(
        mark("closest", { exam: "forced" }, { exam: undefined }),
      )
      student(...undo)
      expect(shown("exam")).toBeNull()
    })
  })

  it("3: a deletion taken back follows the positions when the list changed since", () => {
    olderTask("b", 1, "b")
    olderTask("c", 2, "c")
    const { undo } = student({ do: "delete", kind: "task", record: "b" })
    olderTask("a", 0, "a")
    student(...undo)
    expect(taskOrder().map(([uuid]) => uuid)).toEqual(["a", "b", "c"])
  })

  it("4: every edit of an undo follows the restored ids", () => {
    const { writeStudentEdits: save } = createRecordWriter(db, {
      bringBack: ({ record }) => ({
        record: `${record}-again`,
        isAsBefore: false,
      }),
    })
    student(newEvent("pers-1"), newEvent("pers-2"))
    student(newTask("task-1"), newTask("task-2"))
    const change = (
      kind: "personalEvent" | "task",
      record: string,
      fields: object,
    ) => ({ do: "change", kind, record, fields }) as StudentEdit
    const { undo } = student(
      change("personalEvent", "pers-1", { title: "Renamed" }),
      change("task", "task-1", { text: "Renamed" }),
      change("task", "task-2", { owner: { personalEvent: "pers-2" } }),
      { do: "delete", kind: "personalEvent", record: "pers-1" },
    )
    const { records } = save(undo)
    expect(records).toEqual(
      [
        "pers-1-again",
        "task-1-again",
        "task-2",
        "task-1-again",
        "pers-1-again",
      ].map((record) => ({ record, outcome: "saved" })),
    )
    expect(readRecord("personalEvent", "pers-1-again")).toEqual(eventFields)
    expect(readRecord("task", "task-1-again")).toMatchObject({
      text: "task-1",
      owner: { personalEvent: "pers-1-again" },
    })
    expect(readRecord("task", "task-2")?.owner).toEqual({
      personalEvent: "pers-1-again",
    })
  })
})

describe("the exam mark of a personal event", () => {
  const mark = (exam: "dismissed" | "forced" | null): StudentEdit => ({
    do: "change",
    kind: "personalEvent",
    record: "pers-1",
    fields: { exam },
  })
  const examOf = () => readRecord("personalEvent", "pers-1")

  it("is set, cleared, and taken back", () => {
    student(newEvent("pers-1"))
    expect(examOf()).not.toHaveProperty("exam")
    const set = student(mark("forced"))
    expect(examOf()).toEqual({ ...eventFields, exam: "forced" })
    const cleared = student(mark(null))
    expect(examOf()).toEqual({ ...eventFields, exam: null })
    student(...cleared.undo)
    expect(examOf()?.exam).toBe("forced")
    student(...set.undo)
    expect(examOf()?.exam).toBeNull()
    student(mark("dismissed"))
    expect(examOf()?.exam).toBe("dismissed")
  })

  it("leaves with the event, and comes back with it", () => {
    student(newEvent("pers-1"), mark("forced"))
    const { undo } = student({
      do: "delete",
      kind: "personalEvent",
      record: "pers-1",
    })
    expect(examOf()).toBeUndefined()
    student(...undo)
    expect(examOf()).toEqual({ ...eventFields, exam: "forced" })
  })

  it("reaches the queue under the name the account knows", () => {
    const queued: unknown[] = []
    const { writeStudentEdits: save } = createRecordWriter(db, {
      beforeEdit: ({ do: action, fields }) =>
        void queued.push([action, fields]),
    })
    save([newEvent("pers-1", { exam: "forced" })])
    const { undo } = save([mark(null)])
    save(undo)
    expect(queued).toEqual([
      ["create", { ...eventFields, exam: "forced" }],
      ["change", { exam: null }],
      ["change", { exam: "forced" }],
    ])
  })
})

it("empties everything, then fills it, in one call", () => {
  student(newEvent("pers-1"), newTask("task-1"), changeSubject({ note: "A" }))
  device({ do: "empty" }, newEvent("demo-1"))
  expect(
    Object.entries(dump(database))
      .filter(([, rows]) => rows.length > 0)
      .map(([table, rows]) => [table, rows.length]),
  ).toEqual([["personal_events", 1]])
})
