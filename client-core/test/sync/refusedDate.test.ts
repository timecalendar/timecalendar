import { describe, expect, it } from "vitest"
import {
  type DateMark,
  planAnswer,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesRequest,
} from "../../src/events"
import type { Edit, Fields, LocalRecord } from "../../src/sync/contract"
import { getDerivedId } from "../../src/sync/engine"
import {
  ask,
  BASKETS,
  changeOn,
  linesOf,
  requestOn,
  STUDENT,
} from "../basketDates"
import {
  ACCOUNT,
  createDevice,
  EPOCH_A,
  EVENT,
  joined,
  NOW,
  ok,
} from "./engine/device"
import { id, MONDAY, request } from "./examples/data"
import {
  exchange,
  ServerCalendars,
  type StoredAccount,
} from "./simulator/server"

// A full account refuses the mark of a date: one that the student removed, or one that an
// event of its own replaces. No screen opens a mark, so the screens say only what these
// tests show: where the student can make it leave.

const DAY = "2026-10-29"
const MARK = getDerivedId("dateMark", EVENT, DAY)

const saved = <T>(value: unknown) => JSON.parse(JSON.stringify(value)) as T

const BASKET: LocalRecord = {
  kind: "personalEvent",
  record: EVENT,
  fields: saved<Fields>({ ...BASKETS.events[0], id: undefined }),
}

const contentOf = (records: readonly LocalRecord[]): SeriesContent => ({
  events: records
    .filter(({ kind }) => kind === "personalEvent")
    .map(({ record, fields }) => {
      const { time, ...event } = fields as unknown as Omit<
        SeriesContent["events"][number],
        "id" | "time"
      > & { time: { startsAt: string; endsAt: string } }
      return {
        ...event,
        id: record,
        time: {
          startsAt: new Date(time.startsAt),
          endsAt: new Date(time.endsAt),
        },
      }
    }),
  marks: records
    .filter(({ kind }) => kind === "dateMark")
    .map(({ fields }) => fields as unknown as DateMark),
  tasks: [],
})

/** Two devices of a student with one series, and an account that can be full. */
function open() {
  const account: StoredAccount = {
    id: ACCOUNT,
    epoch: EPOCH_A,
    version: 0,
    restores: [],
    records: new Map(),
    known: new Map(),
  }
  const calendars = new ServerCalendars()
  let isFull = false
  const send = (sent: Parameters<typeof exchange>[2]) =>
    exchange(account, calendars, sent, {
      now: NOW,
      newEpoch: () => EPOCH_A,
      isFull,
    })
  const { kind, record, fields } = BASKET
  const first = { id: id("a", 1), kind, record, at: MONDAY, seen: 0 }
  send({
    ...request(0),
    account: ACCOUNT,
    epoch: EPOCH_A,
    changes: [{ ...first, set: fields }],
  })
  let made = 0
  const device = async () => {
    const created = await createDevice(
      joined({ position: account.version }, [BASKET]),
      { network: { sync: (sent) => Promise.resolve(ok(send(sent))) } },
    )
    const read = async () => contentOf((await created.read()).records)
    /** What an app does with the answer of the student, then a sync. */
    const edit = async (
      requestIn: (content: SeriesContent) => SeriesRequest,
      answer: SeriesAnswer,
    ) => {
      const content = await read()
      const asked = requestIn(content)
      const planned = planAnswer(
        content,
        asked,
        {
          asked: ask(content, asked),
          answer,
          ids: {
            dateMark: ({ event, day }) => getDerivedId("dateMark", event, day),
            changedDate: ({ event, day }) =>
              getDerivedId("changedDate", event, day),
            newId: () => id("c", (made += 1)),
          },
        },
        STUDENT,
      )
      if (!planned) throw new Error("Nothing is written")
      await created.save(saved<Edit[]>(planned.plan.writes))
      await created.client.syncNow()
    }
    const refused = async () =>
      (await created.client.listRefused()).map((item) => item.record)
    return {
      edit,
      refused,
      sync: () => created.client.syncNow(),
      days: async () => linesOf(await read()),
    }
  }
  return {
    device,
    fill: (full: boolean) => {
      isFull = full
    },
    isInAccount: (record: string) =>
      [...account.records.values()].some((one) => one.record === record),
  }
}

const removeIt = (content: SeriesContent) => requestOn(content, DAY)

const CHANGED = getDerivedId("changedDate", EVENT, DAY)

/** Here the date is edited while the account is full. Then the account has room. */
const refusedHere = async (
  requestIn: (content: SeriesContent) => SeriesRequest,
) => {
  const { device, fill, isInAccount } = open()
  const [here, there] = [await device(), await device()]
  fill(true)
  await here.edit(requestIn, "this")
  expect(await here.refused()).toContain(MARK)
  fill(false)
  return { here, there, isInAccount }
}

describe("a removed date that a full account refused", () => {
  it("does not leave by itself once there is room, and still shows elsewhere", async () => {
    const { here, there, isInAccount } = await refusedHere(removeIt)
    await here.sync()
    await there.sync()
    expect(await here.refused()).toEqual([MARK])
    expect(isInAccount(MARK)).toBe(false)
    const [own, others] = [await here.days(), await there.days()]
    expect(others).toHaveLength(own.length + 1)
  })

  it.each([
    [
      "another date is removed",
      (all: SeriesContent) => requestOn(all, "2026-11-05"),
      "this",
    ],
    [
      "another date changes",
      (all: SeriesContent) => changeOn(all, "2026-11-05", 1),
      "this",
    ],
    [
      "the series changes",
      (all: SeriesContent) => changeOn(all, "2026-10-15", 1),
      "all",
    ],
    [
      "the series changes from an earlier date on",
      (all: SeriesContent) => changeOn(all, "2026-10-22", 1),
      "following",
    ],
    [
      "the series ends before it",
      (all: SeriesContent) => requestOn(all, "2026-10-22"),
      "following",
    ],
    [
      "the series is deleted",
      (all: SeriesContent) => requestOn(all, "2026-10-15"),
      "all",
    ],
  ] as const)("does not leave when %s", async (_, requestIn, answer) => {
    const { here, isInAccount } = await refusedHere(removeIt)
    await here.edit(requestIn, answer)
    expect(await here.refused()).toEqual([MARK])
    expect(isInAccount(MARK)).toBe(false)
  })

  it("is settled once the student deletes it on another device too", async () => {
    const { here, there, isInAccount } = await refusedHere(removeIt)
    await there.edit(removeIt, "this")
    expect(isInAccount(MARK)).toBe(true)
    // The first sync brings the mark, and the next one ends what waited.
    await here.sync()
    await here.sync()
    expect(await here.refused()).toEqual([])
    expect(await here.days()).toEqual(await there.days())
  })
})

describe("the mark of a changed date that a full account refused", () => {
  it("stays refused when the date changes again, which shows well everywhere", async () => {
    const { here, there, isInAccount } = await refusedHere((all) =>
      changeOn(all, DAY, 1),
    )
    await here.edit((all) => changeOn(all, DAY, 1, "Final"), "this")
    await there.sync()
    expect(isInAccount(CHANGED)).toBe(true)
    expect(await here.refused()).toEqual([MARK])
    expect(await there.days()).toEqual(await here.days())
  })
})
