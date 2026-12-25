/** @jest-environment ./jest/node-environment.js */
import { onlineManager } from "@tanstack/react-query"
import {
  type ClassCopy,
  getClassMarkKey,
} from "@timecalendar/client-core/classes"
import { ACCOUNT_LIMITS } from "@timecalendar/client-core/limits"
import type { CalendarOnServer } from "@timecalendar/client-core/sync"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { type StudentEdit, syncStorage, writeStudentEdits } from "@/db"
import {
  updateName,
  upsert,
} from "@/features/calendar-sources/data/user-calendars/repository"
import { readDisk } from "@/test-support/account-phone"
import {
  type AccountServers,
  createAccountServers,
  type Student,
  toResponse,
} from "@/test-support/account-servers"
import { migrateAppDatabase } from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  answerSheet,
  createPhone,
  joinWith,
  ofKind,
  openSheet,
  type Phone,
  readAccountOf,
  readPhone,
  readQuestion,
  settle,
  sync,
} from "@/test-support/phones"

// The cases 1 to 15 of docs/projects/cloud-sync/edge-cases.md on whole phones: their
// sessions, engines, databases and calls are the real ones, the servers are in memory.
// Two of them are elsewhere: case 9, killed at any moment, in account-client.test.ts, and
// case 13, the data of the old app, in update-then-join.test.ts.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}))
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)

const AT = "2026-06-14T09:00:00.000Z"

let database: NodeExpoDatabase
let servers: AccountServers
let lea: Student
let tom: Student

/** Called before our server has a request: an answer in its place, or null. */
let onRequest: (route: string, bytes: number) => Response | null = () => null

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  // The app logs each request in development.
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  onlineManager.setOnline(true)
  onRequest = () => null
  servers = createAccountServers()
  lea = servers.createStudent("lea", IDENTITIES.google)
  tom = servers.createStudent("tom", IDENTITIES.email)
  jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input)
    const route = `${init?.method ?? "GET"} ${new URL(url).pathname}`
    const bytes = Buffer.byteLength(String(init?.body ?? ""))
    return onRequest(route, bytes) ?? servers.serve(url, init)
  })
})
afterEach(() => jest.useRealTimers())

const newPhone = () => createPhone(database)

const event = (
  record: string,
  title: string,
  more: { location?: string; description?: string; hour?: number } = {},
): StudentEdit => {
  const { hour = 8, ...fields } = more
  const at = (hours: number) =>
    `2027-01-12T${String(hours).padStart(2, "0")}:00:00Z`
  return {
    do: "create",
    kind: "personalEvent",
    record,
    fields: {
      title,
      color: "#112233",
      time: { startsAt: at(hour), endsAt: at(hour + 1) },
      ...fields,
    },
  }
}

const task = (record: string, text: string, personalEvent: string) =>
  ({
    do: "create",
    kind: "task",
    record,
    fields: { owner: { personalEvent }, text },
  }) as const satisfies StudentEdit

const subject = (fields: { title?: string; note?: string; color?: string }) =>
  ({
    do: "change",
    kind: "subject",
    record: "maths",
    fields: { rawTitle: "Maths", ...fields },
  }) as const satisfies StudentEdit

const MATHS: ClassCopy = {
  uid: "maths-1",
  title: "Maths",
  titleKey: "maths",
  start: "2027-01-11T08:00:00Z",
  end: "2027-01-11T10:00:00Z",
  location: "B12",
  calendarId: null,
  hadTwin: false,
}
const MATHS_MARK = getClassMarkKey(MATHS)!

let calendars = 0
/** A new import of a link: our server gives a calendar of its own each time. */
function importLink(
  address: string,
  { name = "Licence", schoolId = null as string | null } = {},
): CalendarOnServer {
  calendars += 1
  const id = `10000000-0000-4000-8000-${String(calendars).padStart(12, "0")}`
  const calendar = {
    id,
    token: `token-${calendars}`,
    name,
    schoolName: "School",
    schoolId,
    lastUpdatedAt: AT,
    createdAt: AT,
  }
  servers.model.addCalendar(address, calendar)
  return calendar
}

const keepCalendar = ({ id, token, name }: CalendarOnServer) =>
  upsert({
    id,
    token,
    name,
    schoolName: "School",
    schoolId: undefined,
    visible: true,
    createdAt: new Date(AT),
    lastUpdatedAt: new Date(AT),
  })

/** A phone of this student, whose data is in the account. */
async function fillAccount(
  student: Student,
  fill: () => unknown,
): Promise<Phone> {
  const phone = newPhone()
  await phone.use(async (app) => {
    await fill()
    expect(await joinWith(app, student)).toBe("upToDate")
  })
  return phone
}

const oneOfEachKind: readonly StudentEdit[] = [
  subject({ title: "Algèbre", note: "Salle B12" }),
  {
    do: "change",
    kind: "classMark",
    record: MATHS_MARK,
    fields: { class: MATHS, hidden: true },
  },
  event("event-phone", "Dentiste"),
  task("task-phone", "Prendre la carte", "event-phone"),
]

const readQueue = async () => (await syncStorage.read([])).queue

/** The requests that carried something typed on a phone. */
const changesSent = () =>
  servers.requests.flatMap(({ body }) => {
    const { changes = [] } = (body ?? {}) as { changes?: readonly object[] }
    return changes
  })

const titles = (shown: Awaited<ReturnType<typeof readPhone>>, kind: string) =>
  ofKind(shown, kind)
    .map(({ title, name, text }) => String(title ?? name ?? text))
    .sort()

it("case 1: the main phone gives everything to an empty account, once the student agrees", async () => {
  await newPhone().use(async (app) => {
    await keepCalendar(importLink("licence"))
    writeStudentEdits([...oneOfEachKind])
    const before = await readPhone()
    expect(Object.keys(before)).toHaveLength(5)

    expect(await openSheet(app, lea)).toMatchObject({
      account: "notStarted",
      onDevice: { calendars: ["Licence"], personalEvents: 1, tasks: 1 },
    })
    expect(changesSent()).toEqual([])
    await answerSheet(app, "add")
    expect(await sync(app)).toBe("upToDate")
    expect(await readPhone()).toEqual(before)
    expect(readAccountOf(servers, lea)).toEqual(before)
    expect(await readQueue()).toEqual([])
  })
})

it("case 2: an empty phone takes everything, and never empties the account", async () => {
  await fillAccount(lea, async () => {
    await keepCalendar(importLink("licence"))
    writeStudentEdits([...oneOfEachKind])
  })
  const inAccount = readAccountOf(servers, lea)
  servers.requests.length = 0
  await newPhone().use(async (app) => {
    expect(await openSheet(app, lea)).toBeNull()
    expect(app.joining.getState()).toMatchObject({
      step: "done",
      result: { contents: { personalEvents: 1, tasks: 1 }, differences: [] },
    })
    expect(await sync(app)).toBe("upToDate")
    expect(await readPhone()).toEqual(inAccount)
    expect(changesSent()).toEqual([])
    expect(readAccountOf(servers, lea)).toEqual(inAccount)
  })
})

describe("case 3: both sides hold data", () => {
  const fillPhone = async (link: CalendarOnServer) => {
    await keepCalendar(link)
    writeStudentEdits([
      ...oneOfEachKind,
      event("event-both", "Oral de stage", { hour: 14 }),
    ])
  }
  const fillOther = async (link: CalendarOnServer) => {
    await keepCalendar(link)
    writeStudentEdits([
      subject({ title: "Maths de l'ordinateur", color: "#445566" }),
      event("event-account", "Permis"),
      task("task-account", "Réviser le code", "event-account"),
    ])
  }

  it("gives the sum of both, with the values of the account, and tells what differs", async () => {
    const other = await fillAccount(lea, () => fillOther(importLink("anglais")))
    const phone = newPhone()
    const joined = await phone.use(async (app) => {
      await fillPhone(importLink("licence"))
      expect(await openSheet(app, lea)).toMatchObject({
        account: "full",
        isFromOtherAccount: false,
        onDevice: { personalEvents: 2, tasks: 1 },
        inAccount: { personalEvents: 1, tasks: 1 },
        // The note of the subject is only here.
        added: { personalEvents: 2, tasks: 1, subjects: 1 },
      })
      const { contents, differences } = await answerSheet(app, "add")
      expect(contents).toMatchObject({ personalEvents: 3, tasks: 2 })
      expect(differences).toEqual([
        expect.objectContaining({
          kind: "subject",
          field: "title",
          onDevice: "Algèbre",
          inAccount: "Maths de l'ordinateur",
        }),
      ])
      expect(await sync(app)).toBe("upToDate")
      return readPhone()
    })
    expect(titles(joined, "calendar")).toEqual(["Licence", "Licence"])
    expect(titles(joined, "personalEvent")).toEqual([
      "Dentiste",
      "Oral de stage",
      "Permis",
    ])
    expect(titles(joined, "task")).toEqual([
      "Prendre la carte",
      "Réviser le code",
    ])
    // The note was only on the phone: it is added to the subject of the account.
    expect(ofKind(joined, "subject")).toEqual([
      expect.objectContaining({
        title: "Maths de l'ordinateur",
        color: "#445566",
        note: "Salle B12",
      }),
    ])
    expect(readAccountOf(servers, lea)).toEqual(joined)
    // The other phone, and a new one, show the same.
    await other.use(async (app) => {
      expect(await sync(app)).toBe("upToDate")
      expect(await readPhone()).toEqual(joined)
    })
    await newPhone().use(async (app) => {
      expect(await openSheet(app, lea)).toBeNull()
      expect(await readPhone()).toEqual(joined)
    })
  })

  it("takes only the account with [Do not add], and sets the rest aside", async () => {
    await fillAccount(lea, () => fillOther(importLink("anglais")))
    const inAccount = readAccountOf(servers, lea)
    await newPhone().use(async (app) => {
      await fillPhone(importLink("licence"))
      const before = await readPhone()
      expect(await openSheet(app, lea)).not.toBeNull()
      servers.requests.length = 0
      await answerSheet(app, "doNotAdd")
      expect(await sync(app)).toBe("upToDate")
      expect(await readPhone()).toEqual(inAccount)
      expect(changesSent()).toEqual([])
      expect(readAccountOf(servers, lea)).toEqual(inAccount)

      const list = await app.account.client.prepareSignOut()
      expect(await app.account.client.putBack(list.revision)).toEqual({
        step: "done",
      })
      expect(await readPhone()).toEqual(before)
    })
    expect(readAccountOf(servers, lea)).toEqual(inAccount)
  })

  it("changes nothing on either side with [Cancel]", async () => {
    await fillAccount(lea, () => fillOther(importLink("anglais")))
    const inAccount = readAccountOf(servers, lea)
    await newPhone().use(async (app) => {
      await fillPhone(importLink("licence"))
      const before = readDisk(database).tables
      servers.requests.length = 0
      expect(await openSheet(app, lea)).not.toBeNull()
      expect(app.joining.cancel()).toBe(true)
      await settle()
      expect(app.session.getState().status).toBe("signedOut")
      expect(readDisk(database).tables).toEqual(before)
      expect(changesSent()).toEqual([])
      expect(readAccountOf(servers, lea)).toEqual(inAccount)
    })
  })
})

describe("case 4: the tablet of a classmate, with the same timetable", () => {
  it("shows whose data it is before anything enters the account", async () => {
    await fillAccount(lea, async () => {
      await keepCalendar(importLink("licence"))
      writeStudentEdits([event("event-lea", "Permis")])
    })
    const inAccount = readAccountOf(servers, lea)
    await newPhone().use(async (app) => {
      await keepCalendar(importLink("licence"))
      writeStudentEdits([
        event("event-tom", "Judo"),
        event("event-tom-2", "Dentiste"),
        task("task-tom", "Laver le kimono", "event-tom"),
      ])
      const before = readDisk(database).tables
      servers.requests.length = 0
      expect(await openSheet(app, lea)).toMatchObject({
        onDevice: { calendars: ["Licence"], personalEvents: 2, tasks: 1 },
        inAccount: { calendars: ["Licence"], personalEvents: 1, tasks: 0 },
        added: { calendars: [], personalEvents: 2, tasks: 1 },
      })
      expect(changesSent()).toEqual([])
      expect(readAccountOf(servers, lea)).toEqual(inAccount)
      expect(app.joining.cancel()).toBe(true)
      await settle()
      expect(readDisk(database).tables).toEqual(before)
    })
    expect(readAccountOf(servers, lea)).toEqual(inAccount)
  })

  it("says that the data is of another account when he had joined his", async () => {
    await fillAccount(lea, async () => {
      await keepCalendar(importLink("licence"))
      writeStudentEdits([event("event-lea", "Permis")])
    })
    const inAccount = readAccountOf(servers, lea)
    const tablet = await fillAccount(tom, async () => {
      await keepCalendar(importLink("licence"))
      writeStudentEdits([event("event-tom", "Judo")])
    })
    const ofTom = readAccountOf(servers, tom)
    await tablet.use(async (app) => {
      expect(await openSheet(app, lea)).toMatchObject({
        isFromOtherAccount: true,
        onDevice: { personalEvents: 1 },
      })
      await answerSheet(app, "doNotAdd")
      expect(await sync(app)).toBe("upToDate")
      expect(titles(await readPhone(), "personalEvent")).toEqual(["Permis"])
    })
    expect(readAccountOf(servers, lea)).toEqual(inAccount)
    expect(readAccountOf(servers, tom)).toEqual(ofTom)
  })
})

describe("cases 5 to 7: the calendars of both sides", () => {
  const joinTwoImports = async (
    first: CalendarOnServer,
    second: CalendarOnServer,
  ) => {
    const other = await fillAccount(lea, () => keepCalendar(first))
    const shown = await newPhone().use(async (app) => {
      await keepCalendar(second)
      writeStudentEdits([event("event-phone", "Dentiste")])
      await joinWith(app, lea)
      return readPhone()
    })
    expect(readAccountOf(servers, lea)).toEqual(shown)
    await other.use(async (app) => {
      expect(await sync(app)).toBe("upToDate")
      expect(await readPhone()).toEqual(shown)
    })
    return ofKind(shown, "calendar")
  }

  it("case 5: one link imported on both phones is one calendar", async () => {
    const both = await joinTwoImports(
      importLink("licence"),
      importLink("licence"),
    )
    expect(both).toHaveLength(1)
  })

  it("case 5: asks nothing when the calendar is all there is", async () => {
    await fillAccount(lea, () => keepCalendar(importLink("licence")))
    await newPhone().use(async (app) => {
      await keepCalendar(importLink("licence"))
      expect(await openSheet(app, lea)).toBeNull()
      expect(await sync(app)).toBe("upToDate")
      expect(ofKind(await readPhone(), "calendar")).toHaveLength(1)
    })
    expect(ofKind(readAccountOf(servers, lea), "calendar")).toHaveLength(1)
  })

  it("case 5: keeps the name of the account, and tells the other one", async () => {
    const inAccount = importLink("licence")
    await fillAccount(lea, async () => {
      await keepCalendar(inAccount)
      await updateName(inAccount.id, "L3 Info")
    })
    await newPhone().use(async (app) => {
      const here = importLink("licence")
      await keepCalendar(here)
      await updateName(here.id, "Ma licence")
      writeStudentEdits([event("event-phone", "Dentiste")])
      expect(await openSheet(app, lea)).not.toBeNull()
      const { differences } = await answerSheet(app, "add")
      expect(differences).toEqual([
        expect.objectContaining({
          kind: "calendar",
          field: "name",
          onDevice: "Ma licence",
          inAccount: "L3 Info",
        }),
      ])
      expect(titles(await readPhone(), "calendar")).toEqual(["L3 Info"])
    })
  })

  it("case 6: two links to the same group stay two calendars", async () => {
    const both = await joinTwoImports(
      importLink("group-a"),
      importLink("group-a-again"),
    )
    expect(both).toHaveLength(2)
  })

  it("case 7: one link read with the rules of two schools stays two calendars", async () => {
    const both = await joinTwoImports(
      importLink("licence", { schoolId: "school-1" }),
      importLink("licence", { schoolId: "school-2" }),
    )
    expect(both).toHaveLength(2)
  })
})

it("case 8: two phones start the account at the same second, and it has one calendar", async () => {
  const other = newPhone()
  const first = importLink("licence")
  const second = importLink("licence")
  await newPhone().use(async (app) => {
    await keepCalendar(second)
    writeStudentEdits([event("event-phone", "Dentiste")])
    expect(await openSheet(app, lea)).toMatchObject({ account: "notStarted" })

    // Between the answer of this phone and its request, the other one is faster.
    const { person } = lea.identity
    onRequest = (route) => {
      if (route !== "POST /v1/account") return null
      onRequest = () => null
      const started = servers.model.startAccount(person, { person })
      if ("error" in started) throw new Error(started.error)
      servers.model.sync(person, {
        account: started.answer.account!.id,
        epoch: null,
        position: 0,
        sentAt: "2026-12-24T09:00:00Z",
        format: 1,
        changes: [
          {
            id: "20000000-0000-4000-8000-000000000001",
            kind: "calendar",
            record: "30000000-0000-4000-8000-000000000001",
            at: "2026-12-24T09:00:00Z",
            seen: 0,
            calendar: first.token,
            fields: { name: "Licence", visible: true },
          },
        ],
      } as never)
      return null
    }
    app.joining.answer("add")
    await settle()
    // The account is not empty any more: the student sees it before anything enters.
    if (readQuestion(app)) await answerSheet(app, "add")
    else app.joining.leave()
    expect(await sync(app)).toBe("upToDate")
    const shown = await readPhone()
    expect(ofKind(shown, "calendar")).toHaveLength(1)
    expect(titles(shown, "personalEvent")).toEqual(["Dentiste"])
    expect(readAccountOf(servers, lea)).toEqual(shown)
  })
  await other.use(async (app) => {
    expect(await openSheet(app, lea)).toBeNull()
    expect(ofKind(await readPhone(), "calendar")).toHaveLength(1)
  })
})

describe("case 10: the student edits while the sheet is open", () => {
  const openFull = async (
    use: (app: Parameters<Parameters<Phone["use"]>[0]>[0]) => Promise<void>,
  ) => {
    await fillAccount(lea, () =>
      writeStudentEdits([event("event-lea", "Permis")]),
    )
    await newPhone().use(async (app) => {
      writeStudentEdits([event("event-phone", "Dentiste")])
      expect(await openSheet(app, lea)).toMatchObject({
        onDevice: { personalEvents: 1 },
      })
      await use(app)
      expect(await sync(app)).toBe("upToDate")
      expect(readAccountOf(servers, lea)).toEqual(await readPhone())
      expect(await readQueue()).toEqual([])
    })
  }

  it("asks again with the new counts after something new, then keeps it", async () => {
    await openFull(async (app) => {
      writeStudentEdits([event("event-late", "Oral")])
      app.joining.answer("add")
      await settle()
      expect(readQuestion(app)).toMatchObject({
        onDevice: { personalEvents: 2 },
      })
      expect(titles(readAccountOf(servers, lea), "personalEvent")).toEqual([
        "Permis",
      ])
      await answerSheet(app, "add")
      expect(titles(await readPhone(), "personalEvent")).toEqual([
        "Dentiste",
        "Oral",
        "Permis",
      ])
    })
  })

  it("takes another text of the same event, without asking again", async () => {
    await openFull(async (app) => {
      writeStudentEdits([
        {
          do: "change",
          kind: "personalEvent",
          record: "event-phone",
          fields: { title: "Dentiste, dent du fond" },
        },
      ])
      await answerSheet(app, "add")
      expect(titles(await readPhone(), "personalEvent")).toEqual([
        "Dentiste, dent du fond",
        "Permis",
      ])
    })
  })

  it("does not bring back what was deleted meanwhile", async () => {
    await openFull(async (app) => {
      writeStudentEdits([
        event("event-late", "Oral"),
        { do: "delete", kind: "personalEvent", record: "event-phone" },
      ])
      // The counts are the same: one event for another.
      await answerSheet(app, "add")
      expect(titles(await readPhone(), "personalEvent")).toEqual([
        "Oral",
        "Permis",
      ])
    })
  })
})

describe("case 11: the same event typed on both phones", () => {
  const joinTwoEvents = async (inAccount: StudentEdit, here: StudentEdit) => {
    await fillAccount(lea, () => writeStudentEdits([inAccount]))
    return newPhone().use(async (app) => {
      writeStudentEdits([here, task("task-phone", "Carte", "event-phone")])
      await joinWith(app, lea)
      const shown = await readPhone()
      expect(readAccountOf(servers, lea)).toEqual(shown)
      return shown
    })
  }

  it("is one event when only one has a description, and its task follows", async () => {
    const shown = await joinTwoEvents(
      event("event-lea", "Dentiste", { location: "Lyon" }),
      event("event-phone", "Dentiste", {
        location: "Lyon",
        description: "Radio à prendre",
      }),
    )
    expect(ofKind(shown, "personalEvent")).toEqual([
      expect.objectContaining({
        title: "Dentiste",
        description: "Radio à prendre",
      }),
    ])
    expect(shown["task/task-phone"]).toMatchObject({
      owner: { personalEvent: "event-lea" },
    })
  })

  it.each([
    ["the time", event("event-phone", "Dentiste", { hour: 10 })],
    ["the place", event("event-phone", "Dentiste", { location: "Lyon" })],
    ["the title", event("event-phone", "Dentiste ?")],
  ])("is two events when %s differs", async (_, here) => {
    const shown = await joinTwoEvents(event("event-lea", "Dentiste"), here)
    expect(ofKind(shown, "personalEvent")).toHaveLength(2)
  })

  it("is two events when both have a description, and they differ", async () => {
    const shown = await joinTwoEvents(
      event("event-lea", "Dentiste", { description: "Ordonnance" }),
      event("event-phone", "Dentiste", { description: "Radio" }),
    )
    expect(ofKind(shown, "personalEvent")).toHaveLength(2)
  })
})

it("case 12: the same task typed on both phones is two tasks", async () => {
  await fillAccount(lea, () =>
    writeStudentEdits([
      event("event-lea", "Dentiste"),
      task("task-lea", "Prendre la carte", "event-lea"),
    ]),
  )
  await newPhone().use(async (app) => {
    writeStudentEdits([
      event("event-phone", "Dentiste"),
      task("task-phone", "Prendre la carte", "event-phone"),
    ])
    await joinWith(app, lea)
    const shown = await readPhone()
    expect(ofKind(shown, "personalEvent")).toHaveLength(1)
    expect(titles(shown, "task")).toEqual([
      "Prendre la carte",
      "Prendre la carte",
    ])
    expect(readAccountOf(servers, lea)).toEqual(shown)
  })
})

it("case 14: thousands of items on both sides are sent in parts, cut in two when too large", async () => {
  const COUNT = 1_500
  const many = (by: string, from: number) =>
    Array.from({ length: COUNT }, (_, index) =>
      event(`${by}-${index}`, `Révision ${from + index}`),
    )
  await fillAccount(lea, () => writeStudentEdits(many("lea", 0)))
  await newPhone().use(async (app) => {
    // The last 100 of the account are the first 100 of this phone, typed twice.
    writeStudentEdits(many("phone", COUNT - 100))
    const question = await openSheet(app, lea)
    expect(question).toMatchObject({
      onDevice: { personalEvents: COUNT },
      inAccount: { personalEvents: COUNT },
      added: { personalEvents: COUNT - 100 },
    })
    const LIMIT_BYTES = 60_000
    const refused: number[] = []
    const accepted: number[] = []
    onRequest = (route, bytes) => {
      if (route !== "POST /v1/sync") return null
      const isTooLarge = bytes > LIMIT_BYTES
      ;(isTooLarge ? refused : accepted).push(bytes)
      return isTooLarge
        ? toResponse(413, { statusCode: 413, code: "TOO_LARGE", message: "" })
        : null
    }
    await answerSheet(app, "add")
    for (let run = 0; run < 40 && (await readQueue()).length > 0; run += 1)
      await sync(app)
    expect(await readQueue()).toEqual([])
    expect(refused.length).toBeGreaterThan(0)
    expect(Math.max(...refused)).toBeLessThanOrEqual(
      ACCOUNT_LIMITS.messageBytes,
    )
    expect(accepted.length).toBeGreaterThan(5)
    const shown = await readPhone()
    expect(new Set(titles(shown, "personalEvent")).size).toBe(2 * COUNT - 100)
    expect(ofKind(shown, "personalEvent")).toHaveLength(2 * COUNT - 100)
    expect(readAccountOf(servers, lea)).toEqual(shown)
  })
}, 60_000)

it("case 15: the calendars of both sides go up to the limit of an account", async () => {
  const half = ACCOUNT_LIMITS.calendars / 2
  const fill = async (by: string) => {
    for (let index = 0; index < half; index += 1)
      await keepCalendar(
        importLink(`${by}-${index}`, { name: `${by} ${index}` }),
      )
  }
  await fillAccount(lea, () => fill("lea"))
  await newPhone().use(async (app) => {
    await fill("phone")
    const question = await openSheet(app, lea)
    expect(question?.onDevice.calendars).toHaveLength(half)
    expect(question?.inAccount.calendars).toHaveLength(half)
    await answerSheet(app, "add")
    expect(await sync(app)).toBe("upToDate")
    const shown = await readPhone()
    expect(ofKind(shown, "calendar")).toHaveLength(ACCOUNT_LIMITS.calendars)
    expect(readAccountOf(servers, lea)).toEqual(shown)
  })
})
