/** @jest-environment ./jest/node-environment.js */
import { onlineManager } from "@tanstack/react-query"
import type { AnyChange } from "@timecalendar/client-core/sync"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import {
  type AccountServers,
  createAccountServers,
  type Student,
} from "@/test-support/account-servers"
import { migrateAppDatabase } from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import {
  createPhone,
  event,
  joinWith,
  type Phone,
  readAccountOf,
  readPhone,
  sync,
  task,
} from "@/test-support/phones"

import { type StudentEdit, writeStudentEdits } from "./index"

// What a phone writes by itself, and what the student types in the same item. One date
// of a series is such an item: both phones give it the same id, and its first copy says
// what the series says. The phones are whole, and the server is in memory.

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

let database: NodeExpoDatabase
let servers: AccountServers
let lea: Student

beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-24T09:00:00Z") })
  // The app logs each request in development.
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  onlineManager.setOnline(true)
  servers = createAccountServers()
  lea = servers.createStudent("lea", IDENTITIES.google)
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation((input, init) =>
      Promise.resolve(servers.serve(String(input), init)),
    )
})
afterEach(() => jest.useRealTimers())

const DATE = { kind: "personalEvent", record: "date-1" } as const
type Typed = Extract<
  StudentEdit,
  { do: "change"; kind: "personalEvent" }
>["fields"]
const copy = {
  ...event(DATE.record, "Judo", { hour: 8 }),
  isRepair: true,
} as StudentEdit
const type = (fields: Typed): StudentEdit => ({ do: "change", ...DATE, fields })
const follow = (fields: Typed): StudentEdit =>
  ({ ...type(fields), isRepair: true }) as StudentEdit
const LATER = {
  time: { startsAt: "2027-01-12T14:00:00Z", endsAt: "2027-01-12T15:00:00Z" },
}
const JUDO = { title: "Judo", ...timeOf(8) }

function timeOf(hour: number) {
  const { fields } = event("", "", { hour }) as { fields: Typed }
  return { time: fields.time }
}

/** The date as the account has it, and as each phone shows it in the end. */
async function readEverywhere(phones: readonly Phone[]) {
  for (const phone of phones) await phone.use(sync)
  const shown = [readAccountOf(servers, lea)]
  for (const phone of phones) shown.push(await phone.use(readPhone))
  const [first, ...others] = shown.map((one) => one["personalEvent/date-1"])
  for (const other of others) expect(other).toEqual(first)
  return first
}

const joinedPhone = async () => {
  const phone = createPhone(database)
  await phone.use((app) => joinWith(app, lea))
  return phone
}

/** The phone writes without the network, and sends it at its next turn. */
const write = (phone: Phone, ...edits: readonly StudentEdit[]) =>
  phone.use(() => Promise.resolve(writeStudentEdits([...edits])))

/** What the phones said of the date, change by change. */
const getSent = () =>
  servers.requests
    .filter(({ route }) => route.endsWith("sync"))
    .flatMap(({ body }) => (body as { changes: AnyChange[] }).changes)
    .filter(({ record }) => record === DATE.record)
    .map(({ at, set }) => [at === null ? "repair" : "typed", set])

it("keeps the title of one phone and the hour of the other, on the same date", async () => {
  const [one, other] = [await joinedPhone(), await joinedPhone()]
  await write(one, copy, type({ title: "Judo, belt" }))
  await write(other, copy, type(LATER))
  expect(await readEverywhere([one, other, one])).toMatchObject({
    title: "Judo, belt",
    ...LATER,
  })
  // Two things from each phone. A repair says nothing of when, and what has a time
  // names only what was typed.
  expect(getSent()).toEqual([
    ["repair", expect.objectContaining({ title: "Judo, belt", ...timeOf(8) })],
    ["typed", { title: "Judo, belt" }],
    ["repair", expect.objectContaining({ title: "Judo", ...LATER })],
    ["typed", LATER],
  ])
})

describe.each(["first", "last"] as const)(
  "what a student typed, when the repair of another phone arrives %s",
  (when) => {
    /** Both phones write, and neither knows what the other one wrote. */
    const play = async (repair: StudentEdit, seed: readonly StudentEdit[]) => {
      const [typing, repairing] = [await joinedPhone(), await joinedPhone()]
      if (seed.length > 0) {
        await write(typing, ...seed)
        await readEverywhere([typing, repairing])
      }
      await write(typing, copy, type({ title: "Judo, belt" }))
      jest.setSystemTime(new Date("2026-12-24T10:00:00Z"))
      await write(repairing, repair)
      return readEverywhere(
        when === "first"
          ? [repairing, typing, repairing]
          : [typing, repairing, typing],
      )
    }

    it("stays, with the copy that only fills", async () => {
      expect(await play(copy, [])).toMatchObject({
        ...JUDO,
        title: "Judo, belt",
      })
    })

    it("stays, with a value that only follows the series", async () => {
      const followed = follow({ title: "Judo and karate", ...LATER })
      expect(await play(followed, [copy])).toMatchObject({
        title: "Judo, belt",
        ...LATER,
      })
    })
  },
)

describe("in one call, what the student types and what the phone writes in the same field", () => {
  const typed = type({ title: "Judo, belt" })
  const followed = follow({ title: "Judo 2", ...LATER })

  it.each([
    { when: "before", edits: [typed, followed], behind: "Judo" },
    { when: "after", edits: [followed, typed], behind: "Judo 2" },
  ])(
    "is what the student typed $when the repair, and an undo takes only that back",
    async ({ edits, behind }) => {
      const phone = await joinedPhone()
      await write(phone, copy)
      await readEverywhere([phone])
      const { undo } = await write(phone, ...edits)
      expect(await readEverywhere([phone])).toMatchObject({
        title: "Judo, belt",
        ...LATER,
      })
      const sent = getSent().slice(1)
      expect(sent).toHaveLength(2)
      expect(sent).toContainEqual(["repair", LATER])
      expect(sent).toContainEqual(["typed", { title: "Judo, belt" }])
      await write(phone, ...undo)
      expect(await readEverywhere([phone])).toMatchObject({
        title: behind,
        ...LATER,
      })
    },
  )
})

it("fills a field once, also with an empty value", async () => {
  const phone = await joinedPhone()
  await write(phone, event(DATE.record, "Judo"))
  const fill = (location: string | null) => {
    const fields = { ...(copy as { fields: Typed }).fields, location }
    return write(phone, { ...copy, fields } as StudentEdit)
  }
  await fill(null)
  await fill("Gym")
  expect(await readEverywhere([phone])).toEqual({
    ...(await phone.use(readPhone))["personalEvent/date-1"],
    title: "Judo",
    location: null,
  })
  expect(getSent()).toEqual([
    ["typed", expect.not.objectContaining({ location: null })],
    ["repair", { location: null }],
  ])
})

it("refuses to make a date again under its id while its deletion waits", async () => {
  const phone = await joinedPhone()
  await write(phone, copy, task("task-1", "Buy a belt", DATE.record))
  await phone.use(sync)
  const before = readAccountOf(servers, lea)
  expect(Object.keys(before)).toHaveLength(2)
  const removed: StudentEdit = { do: "delete", ...DATE }
  // Nothing of the call is saved.
  await expect(write(phone, removed, copy)).rejects.toThrow("deleted")
  expect(await phone.use(readPhone)).toEqual(before)
  await phone.use(async () => {
    writeStudentEdits([removed])
    const other = event("other", "Padel")
    expect(() => writeStudentEdits([other, copy])).toThrow("deleted")
    expect(await readPhone()).toEqual({})
  })
  // The deletion still goes to the account, and the task with it.
  await phone.use(sync)
  expect(readAccountOf(servers, lea)).toEqual({})
})
