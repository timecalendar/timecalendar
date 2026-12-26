/** @jest-environment ./jest/node-environment.js */
import type {
  AnyRecord,
  CalendarMatch,
  CalendarOnServer,
  Comparison,
  Download,
  LocalRecord,
  SyncMemory,
  SyncOperation,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"

import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { readDevice } from "@/test-support/sync-device"
import { insertPersonalEvent } from "@/test-support/task-database"

import {
  activityLogs,
  calendarEvents,
  checklistItems,
  classMarks,
  db,
  eq,
  personalEvents,
  subjectOverrides,
  userCalendars,
  writeSyncOperations,
} from "./index"
import { runMigrations } from "./migrate"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const NOW = new Date("2027-01-10T08:00:00.000Z")
const DAY = 24 * 60 * 60 * 1000
const FROM = "2027-01-11T08:00:00.000Z"
const TO = "2027-01-11T10:00:00.000Z"

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => clearAppDatabase(database))

const serverCalendar = (id: string): CalendarOnServer => ({
  id,
  token: `token-${id}`,
  name: `Server ${id}`,
  schoolName: null,
  schoolId: null,
  lastUpdatedAt: "2026-12-01T00:00:00Z",
  createdAt: "2026-09-01T00:00:00Z",
})

const lesson = (uid: string, calendar: string, title = uid) => ({
  uid,
  title,
  color: "#112233",
  groupColor: "#112233",
  startsAt: FROM,
  endsAt: TO,
  exportedAt: FROM,
  location: null,
  allDay: false,
  teachers: "[]",
  tags: "[]",
  type: "class",
  userCalendarId: calendar,
})

/** A phone of today: rows as the screens write them, without `field_states`. */
function seedPhone(): void {
  const { schoolName, schoolId, ...server } = serverCalendar("server-phone")
  db.insert(userCalendars)
    .values({
      ...server,
      schoolName,
      schoolId: schoolId ?? null,
      name: "L3 Info",
      visible: false,
      color: "#00AA00",
      subscriptionId: "sub-phone",
    })
    .run()
  db.insert(calendarEvents)
    .values([
      lesson("class-1", "server-phone"),
      lesson("class-2", "server-phone"),
    ])
    .run()
  db.insert(activityLogs)
    .values({
      id: "log-1",
      calendarId: "server-phone",
      calendarName: "L3 Info",
      changeJson: "{}",
      createdAt: FROM,
      updatedAt: FROM,
    })
    .run()
  const event = {
    title: "Dentiste",
    color: "#445566",
    startsAt: FROM,
    endsAt: TO,
    exportedAt: FROM,
  }
  db.insert(personalEvents)
    .values([
      { ...event, uid: "event-1", exam: "forced" },
      // The same event as the account has, and with an imported id.
      { ...event, uid: " event-2 ", title: "Oral", location: "B12" },
    ])
    .run()
  const task = { isChecked: false, createdAt: FROM, updatedAt: FROM }
  db.insert(checklistItems)
    .values([
      {
        ...task,
        uuid: "task-1",
        eventUid: "class-1",
        content: "Apporter la blouse",
        order: 1,
        owner: JSON.stringify({
          class: {
            uid: "class-1",
            title: "class-1",
            calendarId: "server-phone",
          },
        }),
      },
      {
        ...task,
        uuid: "task-2",
        eventUid: " event-2 ",
        content: 'Relire "la fiche"\nles notes 📘',
        order: 1,
      },
    ])
    .run()
  db.insert(subjectOverrides)
    .values({
      normalizedKey: "algo",
      rawTitle: "Algo",
      customTitle: "Algorithmique",
      note: "Salle 4",
      hidden: true,
      updatedAt: FROM,
    })
    .run()
  db.insert(classMarks)
    .values({
      key: "mark-1",
      class: JSON.stringify({ uid: "class-2", calendarId: "server-phone" }),
      exam: "forced",
    })
    .run()
  database.sqlite.exec(
    `INSERT INTO sync_unknown VALUES ('deck', 'deck-1', '{"front":"Q"}', 1)`,
  )
}

const DOWNLOAD: Download = {
  account: "account-1",
  epoch: "epoch-1",
  position: 50,
  restores: [],
  count: 5,
}
const live = (
  kind: string,
  record: string,
  fields: LocalRecord["fields"],
  calendar?: CalendarOnServer,
): AnyRecord =>
  ({
    kind,
    record,
    version: 9,
    fields,
    ...(calendar && { calendar }),
  }) as AnyRecord

const ACCOUNT_RECORDS = [
  live(
    "calendar",
    "sub-account",
    { name: "Ma licence", visible: true },
    serverCalendar("server-account"),
  ),
  live("personalEvent", "event-9", {
    title: "Oral",
    color: "#ABCDEF",
    time: {
      startsAt: "2027-01-11T08:00:00Z",
      endsAt: "2027-01-11T10:00:00Z",
    },
    location: "B12",
  }),
  live("task", "task-9", {
    owner: { personalEvent: "event-9" },
    text: "Venir en avance",
    done: true,
    position: "V",
  }),
  live("subject", "algo", { rawTitle: "ALGO", title: "Algo avancée" }),
]
/** The two calendars come from one school link. */
const MATCHES: readonly CalendarMatch[] = [
  { token: "token-server-phone", subscription: "sub-account" },
]

function compareHere(downloaded = ACCOUNT_RECORDS): Comparison {
  let count = 0
  return compare({
    device: readDevice(),
    download: DOWNLOAD,
    downloaded,
    account: "open",
    person: "person-1",
    calendarMatches: MATCHES,
    now: NOW.toISOString(),
    newId: () => `row-${(count += 1)}`,
  })
}

const MEMORY = {
  status: "on",
  account: "account-1",
  person: "person-1",
  epoch: "epoch-1",
  position: 50,
} as unknown as SyncMemory
/** The whole list of the engine: the comparison, then the end of the download. */
const finish = (operations: readonly SyncOperation[]): SyncOperation[] => [
  ...operations,
  { do: "erase", parts: ["download"] },
  { do: "remember", memory: MEMORY },
]
const write = (operations: readonly SyncOperation[], now = NOW) =>
  writeSyncOperations(operations, { now })

const row = <T>(rows: T[]): T => {
  expect(rows).toHaveLength(1)
  return rows[0]!
}

describe("[Add]", () => {
  beforeEach(seedPhone)

  it("makes one calendar of the same school calendar, and moves its rows", () => {
    write(finish(compareHere().add))

    const calendar = row(db.select().from(userCalendars).all())
    expect(calendar).toMatchObject({
      id: "server-account",
      token: "token-server-account",
      subscriptionId: "sub-account",
      // The account had a name and a visibility. It had no colour.
      name: "Ma licence",
      visible: true,
      color: "#00AA00",
    })
    const classes = db.select().from(calendarEvents).all()
    expect(classes.map((one) => [one.uid, one.userCalendarId])).toEqual([
      ["class-1", "server-account"],
      ["class-2", "server-account"],
    ])
    // The copy of a class stays as it was written.
    const mark = row(db.select().from(classMarks).all())
    expect(mark).toMatchObject({ key: "mark-1", exam: "forced" })
    expect(JSON.parse(mark.class!)).toMatchObject({ uid: "class-2" })
    const task = row(
      db
        .select()
        .from(checklistItems)
        .where(eq(checklistItems.uuid, "task-1"))
        .all(),
    )
    expect(task).toMatchObject({
      eventUid: "class-1",
      content: "Apporter la blouse",
    })
  })

  it("keeps the tasks of an event that becomes the one of the account", () => {
    write(finish(compareHere().add))

    const events = db.select().from(personalEvents).all()
    expect(events.map(({ uid }) => uid).toSorted()).toEqual([
      "event-1",
      "event-9",
    ])
    const tasks = db
      .select()
      .from(checklistItems)
      .where(eq(checklistItems.eventUid, "event-9"))
      .all()
    expect(
      tasks.toSorted((a, b) => a.order - b.order).map(({ content }) => content),
    ).toEqual(["Venir en avance", 'Relire "la fiche"\nles notes 📘'])
  })

  it("keeps the value of the account and fills what it never had", () => {
    write(finish(compareHere().add))

    expect(row(db.select().from(subjectOverrides).all())).toMatchObject({
      customTitle: "Algo avancée",
      note: "Salle 4",
      hidden: true,
    })
  })

  it("has nothing left to change when the comparison runs again", () => {
    const { add } = compareHere()
    write(finish(add))
    const joined = readDevice()
    const again = compare({
      device: joined,
      download: DOWNLOAD,
      downloaded: ACCOUNT_RECORDS,
      account: "open",
      person: "person-1",
      calendarMatches: MATCHES,
      now: NOW.toISOString(),
      newId: () => "never",
    })
    expect(again.sheet).toBeNull()
    expect(again.differences).toEqual([])
    expect(again.add).toEqual([])
  })
})

describe("[Do not add]", () => {
  beforeEach(seedPhone)

  it("shows the data of the account only", () => {
    write(finish(compareHere().doNotAdd))
    const { records } = readDevice()
    expect(records.map(({ kind, record }) => `${kind} ${record}`)).toEqual(
      ACCOUNT_RECORDS.map(({ kind, record }) => `${kind} ${record}`).toSorted(
        (a, b) => order(a) - order(b),
      ),
    )
    // The classes of the other person go too.
    expect(db.select().from(calendarEvents).all()).toEqual([])
  })

  it("keeps the classes of a school calendar that the account has too", () => {
    const [, ...others] = ACCOUNT_RECORDS
    const own = live(
      "calendar",
      "sub-phone",
      { name: "Ma licence", visible: true },
      serverCalendar("server-phone"),
    )
    db.insert(userCalendars)
      .values({
        ...serverCalendar("server-gone"),
        schoolId: null,
        name: "Anglais B2",
        visible: true,
        subscriptionId: "sub-gone",
      })
      .run()
    db.insert(calendarEvents).values(lesson("class-3", "server-gone")).run()
    const before = dump(database)

    write(finish(compareHere([own, ...others]).doNotAdd))
    expect(row(db.select().from(userCalendars).all())).toMatchObject({
      id: "server-phone",
      name: "Ma licence",
    })
    expect(
      db
        .select()
        .from(calendarEvents)
        .all()
        .map(({ uid }) => uid),
    ).toEqual(["class-1", "class-2"])

    write([{ do: "putBack" }])
    expect(withoutState(dump(database))).toEqual(withoutState(before))
  })

  it("leaves no class when all the calendars go", () => {
    write([{ do: "erase", parts: ["records"] }])
    expect(db.select().from(calendarEvents).all()).toEqual([])
  })
  const KINDS = ["calendar", "subject", "classMark", "personalEvent", "task"]
  const order = (name: string) => KINDS.indexOf(name.split(" ")[0]!)
})

describe.each(["add", "doNotAdd"] as const)("one transaction, %s", (choice) => {
  beforeEach(() => {
    seedPhone()
    write([{ do: "hold", download: DOWNLOAD, records: ACCOUNT_RECORDS }])
  })

  it("leaves the phone as it was when it is killed at any step", () => {
    const operations = finish(compareHere()[choice])
    const before = dump(database)
    let steps = 0
    database.onExecute = () => (steps += 1)
    write(operations)
    database.onExecute = undefined
    const total = steps
    const after = dump(database)
    expect(after).not.toEqual(before)
    expect(total).toBeGreaterThan(30)
    restore(before)

    for (let step = 1; step <= total; step += 1) {
      let done = 0
      let isDead = false
      database.onExecute = (source) => {
        done += 1
        // A dead process runs nothing more, not even its rollback.
        if (isDead || done === step) {
          isDead = true
          throw new Error(`killed before: ${source}`)
        }
      }
      expect(() => write(operations)).toThrow()
      expect(isDead).toBe(true)
      database.onExecute = undefined
      // What SQLite does with the journal when the app opens again.
      if (database.sqlite.isTransaction) database.sqlite.exec("ROLLBACK")
      expect([step, dump(database)]).toEqual([step, before])
    }

    write(operations)
    expect(withoutSequence(dump(database))).toEqual(withoutSequence(after))
  })

  it("changes nothing when there is no room for the copy", () => {
    const long = "x".repeat(200_000)
    db.update(subjectOverrides).set({ note: long }).run()
    const operations = finish(compareHere()[choice])
    const before = dump(database)
    // The pages that other tests freed would be room.
    database.sqlite.exec("VACUUM")
    const { page_count: pages } = database.sqlite
      .prepare("PRAGMA page_count")
      .get() as { page_count: number }
    database.sqlite.exec(`PRAGMA max_page_count = ${pages + 5}`)
    try {
      expect(() => write(operations)).toThrow()
      expect(database.sqlite.isTransaction).toBe(false)
      expect(dump(database)).toEqual(before)
    } finally {
      database.sqlite.exec("PRAGMA max_page_count = 1073741823")
    }
    // Room again: the same answer now works.
    write(operations)
    expect(readDevice().setAside).toEqual({ savedAt: NOW.toISOString() })
  })

  it("gives the same phone when it is applied twice", () => {
    const operations = finish(compareHere()[choice])
    write(operations)
    const once = dump(database)
    write(operations)
    expect(dump(database)).toEqual(once)
  })

  it("puts everything back from the copy", () => {
    const before = dump(database)
    write(finish(compareHere()[choice]))
    expect(withoutState(dump(database))).not.toEqual(withoutState(before))
    write([{ do: "putBack" }])
    expect(withoutState(dump(database))).toEqual(withoutState(before))
    // As a phone that never signed in.
    expect(dump(database).sync_state).toEqual([])
    expect(dump(database).set_aside_rows).toEqual([])
  })
})

/** A number that SQLite never gives twice, also to a write that was undone. */
const withoutSequence = (tables: Record<string, object[]>) => ({
  ...tables,
  sync_queue: tables.sync_queue!.map((one) => ({ ...one, sequence: null })),
})

const withoutState = ({
  sync_state: _state,
  sync_download_records: _download,
  activity_logs: _logs,
  ...tables
}: Record<string, object[]>) => tables

/** The rows as they were, in their order. */
function restore(tables: Record<string, object[]>): void {
  clearAppDatabase(database)
  for (const [table, rows] of Object.entries(tables))
    for (const one of rows) {
      const names = Object.keys(one)
      database.sqlite
        .prepare(
          `INSERT INTO "${table}" (${names.map((name) => `"${name}"`).join()})
           VALUES (${names.map(() => "?").join()})`,
        )
        .run(...(Object.values(one) as string[]))
    }
}

describe("[Cancel]", () => {
  it("leaves no trace of the download that the question needed", () => {
    seedPhone()
    const before = dump(database)
    write([{ do: "hold", download: DOWNLOAD, records: ACCOUNT_RECORDS }])
    compareHere()
    expect(dump(database)).not.toEqual(before)
    write([{ do: "erase", parts: ["download"] }])
    expect(dump(database)).toEqual(before)
  })
})

describe("the copy set aside", () => {
  const isCopyHere = () => readDevice().setAside !== null
  const start = (at: number) => {
    jest.useFakeTimers({ now: at, doNotFake: ["nextTick", "setImmediate"] })
    return runMigrations().finally(() => jest.useRealTimers())
  }
  beforeEach(() => {
    seedPhone()
    write(finish(compareHere().add))
  })

  it("is erased at the first start after 30 days, not before", async () => {
    await start(NOW.getTime() + 30 * DAY - 1)
    expect(isCopyHere()).toBe(true)
    const { set_aside_rows: _, sync_state: _state, ...data } = dump(database)

    await start(NOW.getTime() + 30 * DAY)
    expect(isCopyHere()).toBe(false)
    const { set_aside_rows: left, sync_state: state, ...rest } = dump(database)
    expect(left).toEqual([])
    // The account and the data stay.
    expect(rest).toEqual(data)
    expect(state).toHaveLength(1)
    expect(readDevice().memory).toEqual(MEMORY)
  })

  it("is erased on a phone restored months later from a backup", async () => {
    const backup = dump(database)
    clearAppDatabase(database)
    restore(backup)
    expect(isCopyHere()).toBe(true)
    await start(NOW.getTime() + 200 * DAY)
    expect(isCopyHere()).toBe(false)
    expect(dump(database).set_aside_rows).toEqual([])
  })

  it("lasts 30 days from now when the clock was ahead", async () => {
    const real = NOW.getTime() - 20 * DAY
    await start(real)
    expect(isCopyHere()).toBe(true)
    await start(real + 30 * DAY)
    expect(isCopyHere()).toBe(false)
  })

  it("is not touched by a clock that lost its date", async () => {
    const before = dump(database)
    await start(0)
    expect(dump(database)).toEqual(before)
  })

  it("is replaced by the copy of a later joining", () => {
    const later = new Date(NOW.getTime() + DAY).toISOString()
    write([{ do: "setAside", savedAt: later }, { do: "putBack" }])
    expect(row(db.select().from(userCalendars).all()).subscriptionId).toBe(
      "sub-account",
    )
  })

  it("does not stop the app when it cannot be erased", async () => {
    database.onExecute = (source) => {
      if (source.startsWith('delete from "set_aside_rows"'))
        throw new Error("disk I/O error")
    }
    await start(NOW.getTime() + 31 * DAY)
    database.onExecute = undefined
    expect(isCopyHere()).toBe(true)
  })
})

describe("a calendar that moves", () => {
  it("does not show twice a class that both calendars have", () => {
    const names = { visible: true }
    write([
      {
        do: "put",
        kind: "calendar",
        record: "a",
        fields: { ...names, name: "A" },
        calendar: serverCalendar("1"),
      },
      {
        do: "put",
        kind: "calendar",
        record: "b",
        fields: { ...names, name: "B" },
        calendar: serverCalendar("2"),
      },
    ])
    db.insert(calendarEvents)
      .values([
        lesson("a-maths", "1", "Maths"),
        lesson("b-maths", "2", "Maths"),
        lesson("b-only", "2", "Anglais"),
      ])
      .run()
    write([{ do: "moveCalendar", from: "b", to: "a" }])
    expect(
      db
        .select()
        .from(calendarEvents)
        .all()
        .map(({ uid, userCalendarId }) => [uid, userCalendarId]),
    ).toEqual([
      ["a-maths", "1"],
      ["b-only", "1"],
    ])
    expect(row(db.select().from(userCalendars).all()).name).toBe("A")
  })
})

it("changes an event whose id an older build stored between no-break spaces", () => {
  insertPersonalEvent("\u00a0e\u00a0")
  writeSyncOperations([
    {
      do: "put",
      kind: "personalEvent",
      record: "e",
      fields: { title: "Changed" },
    },
  ])
  expect(db.select().from(personalEvents).all()).toMatchObject([
    { uid: "e", title: "Changed" },
  ])
})
