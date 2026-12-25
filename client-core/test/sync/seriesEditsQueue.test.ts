import { describe, expect, it } from "vitest"
import {
  type DateMark,
  planSeriesEdit,
  type SeriesContent,
  type SeriesEvent,
  type SeriesTask,
} from "../../src/events"
import type {
  AnyChange,
  AnyRecord,
  Edit,
  Fields,
  Json,
  LocalRecord,
  SyncRequest,
} from "../../src/sync/contract"
import { getDerivedId } from "../../src/sync/engine"
import {
  askedIn,
  calendarOf,
  clock,
  contentOf,
  createIds,
  detailsOf,
  editOf,
  EXAMPLES,
  receiveAll,
} from "../seriesEdits"
import { isRepeat } from "./dateParts"
import {
  ACCOUNT,
  createDevice,
  EPOCH_A,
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

// Every edit of the examples as an app saves it: through the queue of the device, then the
// account, then another device. A queue does not send all that the plan writes.

const NAMES = [
  ...new Set(
    EXAMPLES.flatMap(({ events, tasks, marks }) => [
      ...events,
      ...tasks,
      ...marks.map(({ date }) => date.event),
    ]),
  ),
].toSorted()

/** The id that an app would have, in the same order as the names of the examples. */
function idOf(name: string): string {
  const [, derived, event = "", day = ""] =
    /^(mark|date) of (.+) (\d{4}-\d\d-\d\d)$/u.exec(name) ?? []
  if (derived)
    return getDerivedId(
      derived === "mark" ? "dateMark" : "changedDate",
      idOf(event),
      day,
    )
  const [, count] = /^new (\d+)$/u.exec(name) ?? []
  if (count) return id("c", Number(count))
  const rank = NAMES.indexOf(name)
  if (rank < 0) throw new Error(`Unknown name ${name}`)
  return id("b", rank + 1)
}

const HOLDS_AN_ID = new Set(["id", "record", "event", "personalEvent"])

/** As it is saved: with the ids of an app, and its times in text. */
const saved = <T>(value: unknown): T =>
  JSON.parse(JSON.stringify(value), (key, inside: unknown) =>
    HOLDS_AN_ID.has(key) && typeof inside === "string" ? idOf(inside) : inside,
  ) as T

function recordsOf({ events, marks, tasks }: SeriesContent): LocalRecord[] {
  const all = [
    ...events.map((event) => ["personalEvent", event] as const),
    ...marks.map(
      (mark) =>
        ["dateMark", { ...mark, id: createIds().dateMark(mark.date) }] as const,
    ),
    ...tasks.map((task) => ["task", task] as const),
  ]
  return all.map(([kind, one]) => {
    const { id: record, ...fields } = saved<{ id: string } & Fields>(one)
    return { kind, record, fields }
  })
}

type StoredEvent = Omit<SeriesEvent, "id" | "time"> & {
  time: { startsAt: string; endsAt: string }
}

function readAgain(records: readonly LocalRecord[]): SeriesContent {
  const of = <T extends object>(name: string) =>
    records.flatMap(({ kind, record, fields }) =>
      kind === name ? [{ ...(fields as unknown as T), id: record }] : [],
    )
  return {
    events: of<StoredEvent>("personalEvent").map(({ time, ...event }) => ({
      ...event,
      time: {
        startsAt: new Date(time.startsAt),
        endsAt: new Date(time.endsAt),
      },
    })),
    marks: of<DateMark>("dateMark"),
    tasks: of<Omit<SeriesTask, "id">>("task"),
  }
}

/** An account with these records, which two devices already have. */
async function open(records: LocalRecord[]) {
  const account: StoredAccount = {
    id: ACCOUNT,
    epoch: EPOCH_A,
    version: 0,
    restores: [],
    records: new Map(),
    known: new Map(),
  }
  const calendars = new ServerCalendars()
  const send = (sent: SyncRequest<AnyChange>) => {
    const answer = exchange(account, calendars, sent, {
      now: NOW,
      newEpoch: () => EPOCH_A,
    })
    for (const { status } of answer.results)
      if (status === "refused") throw new Error("The account refused an edit")
    return answer
  }
  const read = (): LocalRecord[] => {
    const stored: readonly AnyRecord[] = send({
      ...request(0),
      account: ACCOUNT,
      epoch: EPOCH_A,
    }).records
    return stored.flatMap(({ kind, record, fields }) =>
      fields ? [{ kind, record, fields }] : [],
    )
  }
  send({
    ...request(0),
    account: ACCOUNT,
    epoch: EPOCH_A,
    changes: records.map(({ kind, record, fields }, rank) => ({
      id: id("a", rank + 1),
      kind,
      record,
      at: MONDAY,
      seen: 0,
      set: fields,
    })),
  })
  const device = () =>
    createDevice(joined({ position: account.version }, records), {
      network: { sync: (sent) => Promise.resolve(ok(send(sent))) },
    })
  return { read, writer: await device(), reader: await device() }
}

type Range = { from: Date; to: Date }

/** What shows, and where every task is. */
const shownBy = (records: readonly LocalRecord[], range: Range) => {
  const content = readAgain(records)
  return {
    dates: calendarOf(content, range)
      .map((row) => `${detailsOf(row)} ${row.date.event.id}`)
      .toSorted(),
    tasks: content.tasks
      .map(({ owner, text }) => `${text}: ${JSON.stringify(owner)}`)
      .toSorted(),
  }
}

const STEPS = EXAMPLES.flatMap((example) => {
  const ids = createIds()
  const range = { from: new Date(example.from), to: new Date(example.to) }
  let content = contentOf(example)
  return example.steps.flatMap((step, rank) => {
    const before = content
    const plan = planSeriesEdit({
      content,
      open: step.open,
      edit: editOf(step),
      clock,
      question: askedIn(step),
      answer: step.answer,
      ids,
    })
    if (!plan || plan.writes.length === 0) return []
    content = receiveAll(content, plan.writes)
    // This account does not take a rule of a newer app.
    const isKnown = [...plan.writes, ...plan.undo].every(
      (write) =>
        write.do === "delete" ||
        write.kind !== "personalEvent" ||
        !write.fields.repeat ||
        isRepeat(saved<Json>(write.fields.repeat)),
    )
    if (!isKnown) return []
    const name = `${example.name}, step ${rank + 1}`
    return [[name, { before, plan, after: content, range }] as const]
  })
})

describe("an edit of a series that goes through the queue", () => {
  it.each(STEPS)(
    "is the same in the account: %s",
    async (_, { before, plan, after, range }) => {
      const { read, writer, reader } = await open(recordsOf(before))
      const everywhere = async () => {
        await writer.client.syncNow()
        await reader.client.syncNow()
        return [
          read(),
          (await writer.read()).records,
          (await reader.read()).records,
        ]
      }
      await writer.save(saved<Edit[]>(plan.writes))
      for (const records of await everywhere())
        expect(shownBy(records, range)).toEqual(
          shownBy(recordsOf(after), range),
        )

      await writer.save(saved<Edit[]>(plan.undo))
      const undone = recordsOf(receiveAll(after, plan.undo))
      for (const records of await everywhere())
        expect(shownBy(records, range)).toEqual(shownBy(undone, range))
    },
  )

  it.each(STEPS)(
    "is taken back before the first sync: %s",
    async (_, { before, plan, after, range }) => {
      const { read, writer, reader } = await open(recordsOf(before))
      await writer.save(saved<Edit[]>(plan.writes))
      await writer.save(saved<Edit[]>(plan.undo))
      await writer.client.syncNow()
      await reader.client.syncNow()
      const undone = recordsOf(receiveAll(after, plan.undo))
      for (const records of [read(), (await reader.read()).records])
        expect(shownBy(records, range)).toEqual(shownBy(undone, range))
    },
  )
})
