import { describe, expect, it } from "vitest"
import type {
  LocalRecord,
  OfferedText,
  PageAnswer,
  SyncAnswer,
  SyncOperation,
} from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { Draft } from "../../../src/sync/engine/draft"
import { closeRestored } from "../../../src/sync/engine/offers"
import {
  createDevice,
  EPOCH_B,
  EVENT,
  event,
  iso,
  joined,
  NOW,
  page,
  restart,
  row,
  TASK,
  task,
} from "./device"

// The student had closed the line of an item, and asks for the same text in another
// line. The item is on the screen again, and its creation waits. Then the account says
// that this item was deleted.

const DAY = 24 * 60 * 60 * 1000
const LATER = iso(NOW + 20 * DAY)
const back = getRestoredId({ kind: "personalEvent", record: EVENT })
const mine = event({ title: "mine" }, back)

const toOffer = (
  item: LocalRecord,
  more: Partial<OfferedText> = {},
): OfferedText => ({
  ...item,
  tasks: [],
  deletedHere: false,
  offeredAt: iso(NOW),
  closed: true,
  restored: false,
  ...more,
})
const lineOf = (...offer: Parameters<typeof toOffer>): SyncOperation => ({
  do: "offer",
  offer: toOffer(...offer),
})
const creationOf = ({ kind, record, fields }: LocalRecord) =>
  row({
    kind,
    record,
    action: "create",
    fields: Object.keys(fields),
    at: null,
    seen: 0,
  })

/** The line of the item was closed, and the student asked for it in `asked`. */
const deviceWith = (
  asked: SyncOperation,
  item = mine,
  others: readonly LocalRecord[] = [],
  memory: Parameters<typeof joined>[0] = {},
) =>
  createDevice([
    ...joined(memory, [...others, item], [creationOf(item)]),
    lineOf(item),
    asked,
  ])
type Device = Awaited<ReturnType<typeof deviceWith>>

const readLines = async (device: Device) =>
  (await device.read()).offers.map(
    ({ record, closed, restored, offeredAt }) => ({
      record,
      isOpen: !closed && !restored,
      offeredAt,
    }),
  )
const deletionOf = ({ kind, record }: LocalRecord, version: number) =>
  ({ kind, record, version, deleted: true }) as const
/** The creation came too late. */
const isGone =
  (item: LocalRecord, more: Partial<PageAnswer> = {}) =>
  ({ changes }: { changes: readonly { id: string }[] }) => ({
    status: "ok" as const,
    answer: page({
      results: changes.map(({ id }) => ({ id, status: "gone", version: 42 })),
      records: [deletionOf(item, 42)],
      position: 42,
      ...more,
    }),
  })
const syncLater = async (
  device: Device,
  ...answers: Parameters<Device["answer"]>
) => {
  device.setNow(NOW + 20 * DAY)
  device.answer(...answers)
  await device.client.syncNow()
}
const inRestored = lineOf(event({ title: "mine" }), { restored: true })
const DOWNLOAD: readonly SyncAnswer[] = [
  restart(EPOCH_B, []),
  page({
    epoch: EPOCH_B,
    restores: [],
    records: [deletionOf(mine, 42)],
    position: 42,
    count: 0,
  }),
]

describe("a text that was asked for again, and goes again", () => {
  it.each([
    ["a page", [isGone(mine)]],
    ["a whole download", DOWNLOAD],
  ] as const)(
    "has an open line and 30 new days, after %s",
    async (_, answers) => {
      const device = await deviceWith(inRestored)
      await syncLater(device, ...answers)
      expect((await device.read()).records).toEqual([])
      expect(await readLines(device)).toEqual([
        { record: back, isOpen: true, offeredAt: LATER },
      ])
    },
  )

  it("has one too when another part of its line could not come back", async () => {
    const item = task(
      "mine",
      getRestoredId({ kind: "task", record: TASK }),
      back,
    )
    const device = await deviceWith(
      lineOf(event({ title: "lost to another" }), { tasks: [task("mine")] }),
      item,
      [event({ title: "another" }, back)],
    )
    await syncLater(device, isGone(item))
    expect(await readLines(device)).toEqual([
      { record: item.record, isOpen: true, offeredAt: LATER },
      { record: EVENT, isOpen: false, offeredAt: iso(NOW) },
    ])
  })

  it("stays closed when the student closes it after that", async () => {
    const device = await deviceWith(inRestored)
    await syncLater(device, isGone(mine))
    const [line] = await device.client.listOffers()
    if (line) await device.client.closeOffer(line)
    const again = page({ position: 43, count: 0 })
    device.answer(again)
    await device.client.syncNow()
    const next = device.openTab()
    await next.start()
    device.answer(again, ...DOWNLOAD)
    await next.syncNow()
    await next.syncNow()
    expect(await readLines(device)).toEqual([
      { record: back, isOpen: false, offeredAt: LATER },
    ])
  })

  // Everything of the other line is on the screen, so the student closed it since.
  it("stays closed when nobody asked for it", async () => {
    const device = await deviceWith(lineOf(event({ title: "mine" })))
    await syncLater(device, isGone(mine))
    expect((await readLines(device)).map(({ isOpen }) => isOpen)).toEqual([
      false,
      false,
    ])
  })

  it("has the same line when the same page is read twice", () => {
    const { offers, queue, records } = {
      offers: [
        toOffer(mine),
        toOffer(event({ title: "mine" }), { restored: true }),
      ],
      queue: [creationOf(mine)],
      records: [mine],
    }
    const draft = new Draft({ offers, queue: [], records: [] })
    const read = () => {
      closeRestored(draft, () => undefined, {
        offers,
        queue,
        records,
        now: LATER,
      })
      return draft.offers
    }
    const once = read()
    expect(once.map(({ closed }) => closed)).toEqual([false])
    expect(read()).toEqual(once)
  })

  it("opens nothing at a start without an account", async () => {
    const device = await deviceWith(inRestored, mine, [], { status: "deleted" })
    const before = await readLines(device)
    device.setNow(NOW + 20 * DAY)
    await device.client.start()
    expect(await readLines(device)).toEqual(before)
  })
})
