/** @jest-environment ./jest/node-environment.js */
import type {
  EventFormValues,
  SeriesContent,
  SeriesEdit,
} from "@timecalendar/client-core/events"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { syncStorage } from "@/db"
import {
  type AccountServers,
  createAccountServers,
  type Student,
} from "@/test-support/account-servers"
import { migrateAppDatabase } from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  createFilledPhone,
  createPhone,
  joinWith,
  type Phone,
  readPhone,
  sync,
} from "@/test-support/phones"
import { readContent, storeContent } from "@/test-support/series-content"
import {
  cutOnThe22nd,
  editDates,
  shownDates,
  ZONE,
} from "@/test-support/series-requests"
import { saveEvents } from "@/test-support/task-database"
import { BASKET } from "@/test-support/weekly-series"

// One date of a part has a note and a place, and the student empties both for all of its
// dates. The part itself never had any, and must say that they are empty: another phone can
// join the account with older ones.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)

const type =
  (typed: { location: string; description: string }) =>
  (opened: EventFormValues): SeriesEdit => ({
    do: "change",
    form: { opened, saved: { ...opened, ...typed }, zone: ZONE },
  })
const fill = type({ location: "Gym", description: "Bring water" })
const empty = type({ location: "", description: "" })

let database: NodeExpoDatabase
let servers: AccountServers
let lea: Student
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-10-12T08:00:00Z") })
  // The app logs each request in development.
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  servers = createAccountServers()
  lea = servers.createStudent("lea", IDENTITIES.google)
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation((input, init) =>
      Promise.resolve(servers.serve(String(input), init)),
    )
})
afterEach(() => void jest.useRealTimers())

/** The dates that show a place or a note. */
const linesWithText = () =>
  shownDates().flatMap(({ date: { event, startsAt } }) =>
    event.location || event.description
      ? [
          `${startsAt.toISOString().slice(5, 10)} ${event.location} ${event.description}`,
        ]
      : [],
  )

const partOf = ({ events }: SeriesContent) =>
  events.find(({ title, repeat }) => title === "Handball" && repeat)!

describe("a note and a place emptied for all the dates of a part", () => {
  let before: SeriesContent
  let queue: string[]
  let first: Phone
  beforeEach(async () => {
    first = await createFilledPhone(database, lea, () => {
      const row = { ...BASKET, location: null }
      saveEvents({ rows: [row], marks: [] })
      cutOnThe22nd()
      before = readContent()
    })
    await first.use(async (app) => {
      editDates("10-29", fill, "this")
      await sync(app)
      editDates("10-29", empty, "all")
      queue = (await syncStorage.read([])).queue.map(
        ({ action, record, fields }) => `${action} ${record} ${fields.join()}`,
      )
      await sync(app)
    })
  })

  it("are sent as emptied by the student, for the part too", () => {
    const { id } = partOf(before)
    expect(partOf(before)).not.toHaveProperty("location")
    expect(queue).toEqual(
      expect.arrayContaining([`set ${id} location`, `set ${id} description`]),
    )
    const sent = servers.requests.flatMap(
      ({ body }) => (body as { changes?: object[] } | null)?.changes ?? [],
    )
    const at = expect.stringMatching(/^2026-10-12T/u) as string
    for (const set of [{ location: null }, { description: null }])
      expect(sent).toContainEqual(
        expect.objectContaining({ record: id, at, set }),
      )
  })

  it("stay empty when another phone joins with older ones", async () => {
    const { id } = partOf(before)
    const older = { location: "Old gym", description: "Old note" }
    const second = createPhone(database)
    await second.use(async (app) => {
      storeContent({
        ...before,
        events: before.events.map((one) =>
          one.id === id ? { ...one, ...older } : one,
        ),
      })
      expect(linesWithText()).toContain("11-05 Old gym Old note")
      expect(await joinWith(app, lea)).toBe("upToDate")
      expect(linesWithText()).toEqual([])
    })
    await first.use(async (app) => {
      await sync(app)
      expect(linesWithText()).toEqual([])
      expect((await readPhone())[`personalEvent/${id}`]).toMatchObject({
        location: null,
        description: null,
      })
    })
  })
})
