/** @jest-environment ./jest/node-environment.js */

import type { Fields } from "@timecalendar/client-core/sync"

import { calendarEvents, type CalendarOnServer, db, userCalendars } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { applyToPhone, signIn } from "@/test-support/sync-memory"

import {
  addAgain,
  findAll,
  getById,
  getByToken,
  nameToShare,
  remove,
  saveSubscriptionsAtStart,
  setOwnName,
  setVisible,
  updateName,
  updateNames,
  upsert,
} from "./repository"
import { calendarOnServer, type UserCalendar } from "./types"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
})

const calendar: UserCalendar = {
  id: "cal-1",
  token: "tok-1",
  name: "ENSEEIHT",
  schoolName: "ENSEEIHT",
  schoolId: "school-1",
  lastUpdatedAt: new Date("2026-06-14T09:00:00.000Z"),
  createdAt: new Date("2026-06-10T08:00:00.000Z"),
  visible: true,
}
const second: UserCalendar = {
  ...calendar,
  id: "cal-2",
  token: "tok-2",
  visible: false,
}

/** The rows of a version that had no subscriptions. */
const seed = () =>
  db
    .insert(userCalendars)
    .values(
      [calendar, second].map((one) => ({
        ...calendarOnServer(one),
        visible: one.visible,
      })),
    )
    .run()

const rows = () => db.select().from(userCalendars).all()
const subscriptions = () => rows().map(({ subscriptionId }) => subscriptionId)
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u

/** The calendars without their subscriptions, which are random. */
const held = async () =>
  (await findAll()).map(({ subscriptionId: _, ...calendar }) => calendar)

const seedClass = (uid: string, userCalendarId: string) =>
  db
    .insert(calendarEvents)
    .values({
      uid,
      title: uid,
      color: "#1E88E5",
      groupColor: "#1E88E5",
      startsAt: "2026-06-16T09:00:00.000Z",
      endsAt: "2026-06-16T10:30:00.000Z",
      exportedAt: "2026-06-15T08:00:00.000Z",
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
    .map(({ uid }) => uid)

describe("user-calendars repository", () => {
  it("findAll, getById and getByToken read calendars back as they were", async () => {
    seed()
    expect(await held()).toEqual([calendar, second])
    expect(await getById("cal-2")).toEqual(second)
    expect(await getByToken("tok-1")).toEqual(calendar)
    expect(await getById("missing")).toBeUndefined()
    expect(await getByToken("missing")).toBeUndefined()
  })

  it("upsert stores a new calendar, with its dates as ISO text", async () => {
    await upsert(calendar)
    expect(await held()).toEqual([calendar])
    expect(db.select().from(userCalendars).get()).toMatchObject({
      id: "cal-1",
      lastUpdatedAt: "2026-06-14T09:00:00.000Z",
    })
  })

  it("upsert replaces the calendar that has the same id", async () => {
    seed()
    await upsert({ ...calendar, name: "Renamed" })
    expect(await held()).toEqual([{ ...calendar, name: "Renamed" }, second])
  })

  it("remove deletes the calendar and its synced classes only", async () => {
    seed()
    seedClass("e-1", "cal-1")
    seedClass("e-2", "cal-2")
    await remove("cal-1")
    expect(await held()).toEqual([second])
    expect(classes()).toEqual(["e-2"])
  })

  it("remove keeps the classes when the calendar cannot be deleted", async () => {
    seed()
    seedClass("e-1", "cal-1")
    database.onExecute = (source) => {
      if (/^delete from "user_calendars"/iu.test(source))
        throw new Error("disk full")
    }
    await expect(remove("cal-1")).rejects.toThrow("disk full")
    expect(await findAll()).toHaveLength(2)
    expect(classes()).toEqual(["e-1"])
  })

  it("setVisible changes that calendar only", async () => {
    seed()
    await setVisible("cal-1", false)
    expect(await held()).toEqual([{ ...calendar, visible: false }, second])
  })

  // The sync writes names through this. A full-row write there would carry
  // fromCalendarForPublic's hard-coded `visible: true` and unhide a hidden
  // calendar on every sync.
  it("updateNames changes names only: a hidden calendar stays hidden", async () => {
    seed()
    await updateNames([
      { id: "cal-1", name: "L3 Informatique" },
      { id: "cal-2", name: "M1 Réseaux" },
      { id: "missing", name: "Nobody" },
    ])
    expect(await held()).toEqual([
      { ...calendar, name: "L3 Informatique" },
      { ...second, name: "M1 Réseaux" },
    ])
  })

  it("updateNames keeps the date the server gives, and writes nothing twice", async () => {
    seed()
    const refreshed = "2026-12-24T08:12:00.000Z"
    const answer = [
      { id: "cal-1", name: calendar.name, lastUpdatedAt: refreshed },
      { id: "cal-2", name: second.name },
    ]
    await updateNames(answer)
    expect(await held()).toEqual([
      { ...calendar, lastUpdatedAt: new Date(refreshed) },
      second,
    ])

    const updates: string[] = []
    database.onExecute = (source) => {
      if (/^update/iu.test(source)) updates.push(source)
    }
    await updateNames(answer)
    expect(updates).toEqual([])
  })

  it("updateNames keeps the date beside a name of the student", async () => {
    await upsert(calendar)
    await setOwnName("cal-1", "Mine")
    const lastUpdatedAt = "2026-12-24T08:12:00.000Z"
    await updateNames([{ id: "cal-1", name: calendar.name, lastUpdatedAt }])
    expect(rows()).toMatchObject([
      { name: "Mine", serverName: calendar.name, lastUpdatedAt },
    ])
  })

  it("updateNames changes no name when one of them fails", async () => {
    seed()
    let updates = 0
    database.onExecute = (source) => {
      if (/^update/iu.test(source) && ++updates === 2)
        throw new Error("disk full")
    }
    await expect(
      updateNames([
        { id: "cal-1", name: "L3 Informatique" },
        { id: "cal-2", name: "M1 Réseaux" },
      ]),
    ).rejects.toThrow("disk full")
    expect(await held()).toEqual([calendar, second])
  })

  it("updateNames with nothing to rename does not touch the database", async () => {
    const statements: string[] = []
    database.onExecute = (source) => void statements.push(source)
    await updateNames([])
    expect(statements).toEqual([])
  })

  it("updateName changes the name only, and never adds a calendar", async () => {
    seed()
    await updateName("cal-2", "L3 Informatique")
    await expect(updateName("missing", "Anything")).resolves.toBeUndefined()
    expect(await held()).toEqual([
      calendar,
      { ...second, name: "L3 Informatique" },
    ])
  })

  it("keeps the student's own name next to the one the calendar shares", async () => {
    await upsert(calendar)
    await setOwnName("cal-1", "Mine")
    expect(rows()).toMatchObject([{ name: "Mine", serverName: calendar.name }])
  })

  it.each<[string, () => Promise<unknown>]>([
    ["an import", () => upsert({ ...calendar, name: "Shared" })],
    ["a rename without an account", () => updateName("cal-1", "Shared")],
    ["a refresh", () => updateNames([{ id: "cal-1", name: "Shared" }])],
  ])("%s writes the name and the shared one together", async (_, write) => {
    seed()
    await write()
    await upsert(calendar)
    await write()
    expect(rows()[0]).toMatchObject({ name: "Shared", serverName: "Shared" })
  })

  it("saveSubscriptionsAtStart gives one to each calendar that has none, once", () => {
    seed()
    const before = rows()
    saveSubscriptionsAtStart()
    const given = subscriptions()
    expect(given).toEqual([
      expect.stringMatching(UUID),
      expect.stringMatching(UUID),
    ])
    expect(new Set(given).size).toBe(2)
    // The id stays that of the server's calendar, and nothing else moves.
    expect(rows()).toEqual(
      before.map((row, i) => ({ ...row, subscriptionId: given[i] })),
    )

    const statements: string[] = []
    database.onExecute = (source) => void statements.push(source)
    saveSubscriptionsAtStart()
    expect(
      statements.filter((one) => !/^(select|begin|commit)/iu.test(one)),
    ).toEqual([])
    expect(subscriptions()).toEqual(given)
  })

  it("saveSubscriptionsAtStart records a failure, and an edit still works", async () => {
    seed()
    database.onExecute = (source) => {
      if (/^update/iu.test(source)) throw new Error("disk full")
    }
    expect(saveSubscriptionsAtStart).not.toThrow()
    database.onExecute = undefined
    expect(subscriptions()).toEqual([null, null])

    await setVisible("cal-1", false)
    expect(await held()).toEqual([{ ...calendar, visible: false }, second])
    expect(subscriptions()).toEqual([expect.stringMatching(UUID), null])
  })

  it("a new calendar has a subscription, and keeps it for good", async () => {
    await upsert(calendar)
    const [given] = subscriptions()
    expect(given).toEqual(expect.stringMatching(UUID))
    await updateName("cal-1", "Mine")
    await updateNames([{ id: "cal-1", name: "Theirs" }])
    await upsert({ ...calendar, name: "Added again" })
    expect(subscriptions()).toEqual([given])
  })
})

describe("a calendar of an older version, which has the shared name alone", () => {
  const receive = async (fields: Fields, server?: CalendarOnServer | null) => {
    const [record] = subscriptions()
    await applyToPhone({
      do: "put",
      kind: "calendar",
      record: record!,
      fields,
      ...(server !== undefined && { calendar: server }),
    })
  }
  const share = () => nameToShare(subscriptions()[0]!)
  const forgetAccount = () => applyToPhone({ do: "erase", parts: ["memory"] })
  const HOLDERS: [string, () => Promise<void>][] = [
    ["signed in", async () => undefined],
    ["after keeping the data", () => signIn({ status: "kept" })],
    ["when the phone forgot the account", forgetAccount],
  ]
  beforeEach(async () => {
    seed()
    saveSubscriptionsAtStart()
    await signIn()
  })

  describe.each(HOLDERS)(
    "when the account brings the student's name, %s",
    (_, arrive) => {
      beforeEach(async () => {
        await receive({ name: "Private" })
        await arrive()
      })

      it("shares the name that it had", async () => {
        expect(rows()[0]).toMatchObject({ name: "Private" })
        expect(await share()).toBe("ENSEEIHT")
      })

      it("shares it after a second rename too", async () => {
        await setOwnName("cal-1", "Private again")
        expect(rows()[0]).toMatchObject({ name: "Private again" })
        expect(await share()).toBe("ENSEEIHT")
      })

      it.each<[string, () => Promise<void>]>([
        ["a refresh", () => updateNames([{ id: "cal-1", name: "Refreshed" }])],
        ["an import", () => upsert({ ...calendar, name: "Refreshed" })],
      ])("keeps both names apart in %s", async (_, write) => {
        await write()
        expect(rows()[0]).toMatchObject({
          name: "Private",
          serverName: "Refreshed",
        })
      })
    },
  )

  // The phone forgets the link then. Without a link, `name` alone would be the student's.
  describe.each(HOLDERS)(
    "when the account has no calendar for it, %s",
    (_, arrive) => {
      const isGone = { token: "", serverName: "ENSEEIHT" }

      it("shares the name that it had", async () => {
        await receive({}, null)
        await arrive()
        expect(rows()[0]).toMatchObject({ name: "ENSEEIHT", ...isGone })
        expect(await share()).toBe("ENSEEIHT")
      })

      it("shares it after a rename too", async () => {
        await receive({}, null)
        await arrive()
        await setOwnName("cal-1", "Private")
        expect(rows()[0]).toMatchObject({ name: "Private", ...isGone })
        expect(await share()).toBe("ENSEEIHT")
      })

      it("shares it when the student's name comes in the same answer, or later", async () => {
        await receive({ name: "Private" }, null)
        expect(rows()[0]).toMatchObject({ name: "Private", ...isGone })
        await receive({ name: "Private again" }, null)
        await arrive()
        expect(rows()[0]).toMatchObject({ name: "Private again", ...isGone })
        expect(await share()).toBe("ENSEEIHT")
      })

      it("never shares the student's name of one that came without a link", async () => {
        const facts = { name: "Private", token: "", serverName: null }
        db.update(userCalendars).set(facts).run()
        await receive({}, null)
        await receive({ name: "Private again" }, null)
        await arrive()
        expect(rows()[0]).toMatchObject({ ...facts, name: "Private again" })
        expect(await share()).toBe("")
      })
    },
  )

  it("follows the server when it is added again and the phone forgot the account", async () => {
    await receive({}, null)
    await forgetAccount()
    const added = {
      ...calendar,
      id: "cal-3",
      token: "tok-3",
      name: "Refreshed",
    }
    expect(await addAgain(subscriptions()[0]!, added)).toBe("added")
    expect(rows().find(({ id }) => id === "cal-3")).toMatchObject({
      name: "Refreshed",
      serverName: "Refreshed",
      token: "tok-3",
    })
  })

  it("keeps it when the student gives a name of their own", async () => {
    await setOwnName("cal-1", "Mine")
    expect(rows()[0]).toMatchObject({ name: "Mine", serverName: "ENSEEIHT" })
  })

  it("takes the one of the server when it comes with the student's name", async () => {
    const server = calendarOnServer({ ...calendar, name: "Refreshed" })
    await receive({ name: "Private" }, server)
    expect(rows()[0]).toMatchObject({
      name: "Private",
      serverName: "Refreshed",
    })
  })

  it.each([
    ["without a token", { token: "", serverName: null }],
    ["with a shared name", { serverName: "Shared" }],
  ])("leaves the shared name of one %s", async (_, facts) => {
    db.update(userCalendars).set(facts).run()
    await receive({ name: "Private" })
    await setOwnName("cal-1", "Private again")
    expect(rows()[0]).toMatchObject({ name: "Private again", ...facts })
  })
})
