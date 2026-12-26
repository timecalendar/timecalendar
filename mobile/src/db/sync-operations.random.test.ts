/** @jest-environment ./jest/node-environment.js */
import type {
  AnyRecord,
  CalendarOnServer,
  Download,
  LocalRecord,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createMemoryStorage } from "@timecalendar/client-core/sync/testing"

import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { syncStorage, writeSyncOperations } from "./index"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

const NOW = new Date("2027-01-10T08:00:00.000Z")
const DOWNLOAD: Download = {
  account: "account-1",
  epoch: "epoch-1",
  position: 50,
  restores: [],
  count: null,
}

let database: NodeExpoDatabase
beforeAll(async () => {
  database = await migrateAppDatabase()
})

const serverCalendar = (id: string): CalendarOnServer => ({
  id,
  token: `token-${id}`,
  name: `Server ${id}`,
  schoolName: null,
  lastUpdatedAt: "2026-12-01T00:00:00Z",
  createdAt: "2026-09-01T00:00:00Z",
})

const write = (operations: Parameters<typeof writeSyncOperations>[0]) =>
  writeSyncOperations(operations, { now: NOW })

describe("against the storage in memory", () => {
  /** The same numbers for the same seed (mulberry32). */
  function createRandom(seed: number) {
    let state = seed
    return () => {
      state = (state + 0x6d2b79f5) | 0
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
    }
  }

  const repeat = (every: number) => ({
    from: "2027-01-11",
    shift: 0,
    every,
    unit: "week",
    weekdays: null,
    until: null,
    zone: "Europe/Paris",
  })

  function makeSide(random: () => number, side: string): LocalRecord[] {
    const has = (part: number) => random() < part
    const pick = (count: number) => 1 + Math.floor(random() * count)
    const records: LocalRecord[] = []
    for (let slot = 1; slot <= 5; slot += 1) {
      if (has(0.6))
        records.push({
          kind: "calendar",
          record: has(0.5) ? `sub-${slot}` : `${side}-sub-${slot}`,
          fields: {
            name: `${side} ${slot}`,
            visible: has(0.5),
            ...(has(0.5) && { color: "#123456" }),
          },
          calendar: serverCalendar(has(0.6) ? `${slot}` : `${side}-${slot}`),
        })
      if (has(0.7))
        records.push({
          kind: "subject",
          record: `subject-${slot}`,
          fields: {
            rawTitle: `Subject-${slot}`,
            ...(has(0.6) && { title: `${side} ${slot}` }),
            ...(has(0.4) && { note: has(0.5) ? `${side} note` : null }),
            ...(has(0.4) && { exam: has(0.5) ? "yes" : "no" }),
            ...(has(0.3) && { newer: `${side} newer` }),
          },
        })
      if (has(0.5))
        records.push({
          kind: "classMark",
          record: `mark-${slot}`,
          fields: { class: { uid: `class-${slot}` }, hidden: has(0.5) },
        })
      if (has(0.5))
        records.push({
          kind: "dateMark",
          record: `date-${slot}`,
          fields: {
            date: { event: `event-${slot}`, day: "2027-01-18" },
            hidden: has(0.5),
          },
        })
      if (has(0.7))
        records.push({
          kind: "personalEvent",
          record: has(0.4) ? `event-${slot}` : `${side}-event-${slot}`,
          fields: {
            title: `Event ${pick(2)}`,
            color: "#654321",
            time: {
              startsAt: "2027-01-11T08:00:00Z",
              endsAt: "2027-01-11T10:00:00Z",
            },
            ...(has(0.3) && { description: `${side} text` }),
            ...(has(0.3) && { repeat: has(0.7) ? repeat(pick(2)) : null }),
          },
        })
      if (has(0.3))
        records.push({ kind: "deck", record: `deck-${slot}`, fields: { side } })
    }
    const events = records.filter(({ kind }) => kind === "personalEvent")
    for (let slot = 1; slot <= 8; slot += 1) {
      const event = events[pick(events.length) - 1]
      if (!event || has(0.2)) continue
      records.push({
        kind: "task",
        record: has(0.3) ? `task-${slot}` : `${side}-task-${slot}`,
        fields: {
          owner: has(0.7)
            ? { personalEvent: event.record }
            : { class: { uid: "class-1" } },
          text: `${side} task ${slot}`,
          done: has(0.5),
          position: ["V", "k", "z"][pick(3) - 1]!,
        },
      })
    }
    return uniqueCalendars(records)
  }
  /** One calendar of the server is in a phone once. */
  const uniqueCalendars = (records: LocalRecord[]) => {
    const seen = new Set<string>()
    return records.filter(({ kind, record }) => {
      const key = `${kind} ${record}`
      return !seen.has(key) && seen.add(key)
    })
  }
  const sorted = <T extends { kind: string; record: string }>(
    list: readonly T[],
  ) =>
    list.toSorted((a, b) =>
      `${a.kind} ${a.record}` < `${b.kind} ${b.record}` ? -1 : 1,
    )

  it.each(["add", "doNotAdd"] as const)(
    "writes the same result for 40 pairs, %s",
    async (choice) => {
      for (let seed = 1; seed <= 40; seed += 1) {
        clearAppDatabase(database)
        const random = createRandom(seed)
        const device = makeSide(random, "phone")
        const downloaded = makeSide(random, "account").map(
          (item) => ({ ...item, version: 9 }) as AnyRecord,
        )
        const memory = createMemoryStorage()
        const seedDevice = device.map((item) => ({
          do: "put" as const,
          ...item,
        }))
        await memory.apply(seedDevice, (await memory.read("all")).revision)
        write(seedDevice)
        const first = await memory.read("all")
        expect([seed, sorted((await syncStorage.read("all")).records)]).toEqual(
          [seed, sorted(first.records)],
        )

        let count = 0
        const operations = compare({
          device: first,
          download: DOWNLOAD,
          downloaded,
          account: "open",
          person: "person-1",
          calendarMatches: [],
          now: NOW.toISOString(),
          newId: () => `row-${(count += 1)}`,
        })[choice]
        await memory.apply(operations, first.revision)
        write(operations)
        const expected = await memory.read("all")
        const { records, queue, offers, setAside } =
          await syncStorage.read("all")
        expect([seed, sorted(records)]).toEqual([
          seed,
          sorted(expected.records),
        ])
        expect([seed, queue]).toEqual([seed, expected.queue])
        expect([seed, offers]).toEqual([seed, expected.offers])
        expect([seed, setAside]).toEqual([seed, expected.setAside])
      }
    },
  )
})
