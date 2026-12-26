/** @jest-environment ./jest/node-environment.js */

import { renderHook } from "@testing-library/react-native"

import {
  eventKey,
  repeatText,
  useCalendarEventsSnapshot,
} from "@/features/calendar/data"
import { useSearchIndex } from "@/features/search/data"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  dump,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { changeEvent, deleteEvent } from "@/test-support/personal-event-edits"
import { saveEvents } from "@/test-support/task-database"
import {
  BASKET,
  dateKey,
  DENTIST,
  ON_FRIDAY,
  otherRule,
  replaces,
} from "@/test-support/weekly-series"

import { usePersonalEvents } from "./hooks"
import { isReadOnly, UnknownRuleError } from "./read-only"
import { getById } from "./repository"

// A newer version, or a phone that knows another zone, wrote a rule that this one cannot
// read: the first date shows, says so, and nothing of it is written.

jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual<object>("@/features/settings/prefs"),
  useDisplayZone: () => "Europe/Paris",
}))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const NOW = new Date("2026-10-16T08:00:00.000Z")
const AUTUMN = {
  from: new Date("2026-10-01T00:00:00.000Z"),
  to: new Date("2027-01-01T00:00:00.000Z"),
}

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})
beforeEach(() => clearAppDatabase(database))

describe.each([
  ["a unit", otherRule({ unit: "moon" })],
  ["a zone", otherRule({ zone: "Mars/Olympus" })],
  ["a part", otherRule({ exceptOn: "holidays" })],
  ["a damaged text", "{"],
])("a rule with %s that this version does not know", (_, repeat) => {
  beforeEach(() =>
    saveEvents({
      rows: [{ ...BASKET, repeat }, DENTIST, ON_FRIDAY],
      marks: [],
    }),
  )

  it("shows its first date alone, and says why", async () => {
    const { result } = await renderHook(() => useCalendarEventsSnapshot(AUTUMN))
    const events = result.current.events.filter(
      ({ identity }) => identity.uid === BASKET.uid,
    )
    expect(events.map((event) => event.startsAt.toISOString())).toEqual([
      BASKET.startsAt,
    ])
    expect(events[0]?.series).toEqual({
      rule: null,
      isOwn: false,
      isChanged: false,
      family: BASKET.uid,
    })
    expect(repeatText(i18n.getFixedT("fr"), "fr", null)).toBe(
      "Répétition non prise en charge par cette version",
    )
  })

  it("has one line in the search and in the list", async () => {
    const search = await renderHook(() => useSearchIndex(NOW))
    const list = await renderHook(() => usePersonalEvents(NOW))
    const keys = [BASKET.uid, DENTIST.uid, ON_FRIDAY.uid].sort()
    expect(search.result.current.documents.map(eventKey).sort()).toEqual(keys)
    expect(list.result.current.map(eventKey).sort()).toEqual(keys)
  })

  it("is not written, and neither is a date that an event replaced", async () => {
    const before = dump(database)
    for (const uid of [BASKET.uid, ON_FRIDAY.uid]) {
      const event = await getById(uid)
      expect(event && isReadOnly(event)).toBe(true)
      await expect(deleteEvent({ uid })).rejects.toThrow(UnknownRuleError)
    }
    expect(dump(database)).toEqual(before)
  })
})

describe("a series cut on 22 October into a part whose zone this phone does not know", () => {
  const PART = {
    ...BASKET,
    uid: "part",
    startsAt: "2026-10-22T16:30:00.000Z",
    endsAt: "2026-10-22T18:00:00.000Z",
    repeat: otherRule({ from: "2026-10-22", zone: "Mars/Olympus" }),
    partOf: replaces("2026-10-22"),
  }
  const movedFrom = (day: string) => ({
    ...ON_FRIDAY,
    uid: "moved",
    partOf: replaces(day),
  })

  it("keeps a moved date of that part, which names the first series", async () => {
    saveEvents({ rows: [BASKET, PART, movedFrom("2026-10-29")], marks: [] })
    const before = dump(database)
    expect((await getById("moved"))?.series).toEqual({
      rule: null,
      isOwn: true,
      isChanged: false,
      family: BASKET.uid,
    })
    await expect(deleteEvent({ uid: "moved" })).rejects.toThrow(
      UnknownRuleError,
    )
    await expect(
      changeEvent({ uid: "moved" }, { title: "Match" }),
    ).rejects.toThrow(UnknownRuleError)
    expect(dump(database)).toEqual(before)
  })

  it("still reads the rule of a date from before the cut", async () => {
    saveEvents({ rows: [BASKET, PART, movedFrom("2026-10-15")], marks: [] })
    expect((await getById("moved"))?.series).toMatchObject({
      rule: { zone: "Europe/Paris" },
      isOwn: true,
    })
  })
})

it.each([
  ["an impossible day", '{"event":"basket","day":"2026-10-45"}'],
  ["no day", '{"event":"basket"}'],
  ["another shape", "[]"],
])(
  "reads a changed date with %s as an event that shows once",
  async (_, partOf) => {
    saveEvents({ rows: [BASKET, { ...ON_FRIDAY, partOf }], marks: [] })
    expect((await getById(ON_FRIDAY.uid))?.series).toBeUndefined()

    // The series goes on, and still has the date that the damaged name was about.
    const { result } = await renderHook(() => useCalendarEventsSnapshot(AUTUMN))
    const keys = result.current.events.map(({ identity }) => eventKey(identity))
    expect(keys).toHaveLength(11)
    expect(keys).toEqual(
      expect.arrayContaining([
        ON_FRIDAY.uid,
        dateKey(BASKET.uid, "2026-10-15"),
        dateKey(BASKET.uid, "2026-10-22"),
      ]),
    )

    await changeEvent({ uid: ON_FRIDAY.uid }, { title: "Match" })
    expect((await getById(ON_FRIDAY.uid))?.title).toBe("Match")
    await deleteEvent({ uid: ON_FRIDAY.uid })
    expect(await getById(ON_FRIDAY.uid)).toBeUndefined()
    expect(await getById(BASKET.uid)).toBeDefined()
  },
)
