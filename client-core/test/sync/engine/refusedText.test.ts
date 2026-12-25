import { describe, expect, it } from "vitest"
import type {
  LocalRecord,
  OfferedText,
  PageAnswer,
  Refusal,
  SyncRequest,
} from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import {
  createDevice,
  EVENT,
  event,
  iso,
  joined,
  live,
  NOW,
  ok,
  page,
  row,
  TASK,
  task,
} from "./device"

// The event was brought back. Then a deletion threw away the text "mine" of its
// first task, so this device makes the task again in the event that is back, and
// keeps a line of it. The account refuses the new task, and has it later with
// another text: that one of another device. "mine" must not be lost.

const DAY = 24 * 60 * 60 * 1000
const restoredEvent = getRestoredId({ kind: "personalEvent", record: EVENT })
const restoredTask = getRestoredId({ kind: "task", record: TASK })
const inEvent = (text: string) => task(text, restoredTask, restoredEvent)
const FULL: Refusal = { field: null, reason: "account_full" }

const LINE: OfferedText = {
  ...task("mine"),
  tasks: [],
  deletedHere: false,
  offeredAt: iso(NOW),
  closed: false,
  restored: false,
}

const withLine = () =>
  createDevice([
    ...joined(
      {},
      [event({}, restoredEvent), inEvent("mine")],
      [
        row({
          kind: "task",
          record: restoredTask,
          action: "create",
          fields: ["owner", "text", "done", "position"],
          at: null,
          seen: 0,
        }),
      ],
    ),
    { do: "offer", offer: LINE },
  ])
type Device = Awaited<ReturnType<typeof withLine>>

/** The same answer about each change of the request. */
const answers =
  (result: object, more: Partial<PageAnswer> = {}) =>
  ({ changes }: SyncRequest) =>
    ok(
      page({
        results: changes.map(({ id }) => ({ id, ...result })),
        ...more,
      } as Partial<PageAnswer>),
    )
const refuses = (...refused: readonly Refusal[]) =>
  answers({ status: "refused", refused }, { count: 1 })
const theirs = (version: number): Partial<PageAnswer> => ({
  records: [live(inEvent("theirs"), version)],
  position: version,
  count: 2,
})
/** The text of the other device came first, and stays. */
const loses = answers(
  { status: "ok", version: 43, older: ["text"] },
  theirs(43),
)

const readTask = async (device: Device): Promise<LocalRecord | undefined> =>
  (await device.read()).records.find(({ record }) => record === restoredTask)
const readLines = async (device: Device) =>
  (await device.client.listOffers()).map(({ fields, closed }) => [
    fields.text,
    closed,
  ])
const tick = (device: Device) =>
  device.save([
    {
      do: "change",
      kind: "task",
      record: restoredTask,
      fields: { done: true },
    },
  ])

describe("a text that the account refused, in an event brought back", () => {
  it("keeps its line: the screen shows it twice for a while", async () => {
    const device = await withLine()
    device.answer(refuses(FULL))
    await device.client.syncNow()
    expect((await readTask(device))?.fields.text).toBe("mine")
    expect(await readLines(device)).toEqual([["mine", false]])
  })

  it.each([
    ["the whole item", [FULL]],
    [
      "the whole item, and a field that it does not know",
      [FULL, { field: "extra", reason: "unknown_field" }],
    ],
  ] as const)(
    "is offered once it loses, after a refusal of %s",
    async (_, refused) => {
      const device = await withLine()
      device.answer(refuses(...refused), page(theirs(42)))
      await device.client.syncNow()
      await device.client.syncNow()
      // The account took nothing of it, so nothing is sent again by itself.
      expect((await device.read()).queue).toMatchObject([{ refused }])
      expect((await readTask(device))?.fields.text).toBe("mine")

      await tick(device)
      device.answer(loses)
      await device.client.syncNow()
      expect(device.requests.at(-1)?.changes).toMatchObject([
        { at: null, set: { text: "mine" } },
        { set: { done: true } },
      ])
      expect((await readTask(device))?.fields.text).toBe("theirs")
      expect(await readLines(device)).toEqual([["mine", false]])
    },
  )

  it("is offered once it loses, sent alone after a refusal of another field", async () => {
    const device = await withLine()
    device.answer(
      refuses({ field: "owner", reason: "invalid" }),
      page(theirs(42)),
      loses,
    )
    await device.client.syncNow()
    await device.client.syncNow()
    expect(device.requests.at(-1)?.changes).toContainEqual(
      expect.objectContaining({ at: null, set: { text: "mine" } }),
    )
    expect((await readTask(device))?.fields.text).toBe("theirs")
    expect(await readLines(device)).toEqual([["mine", false]])
  })

  it("has no line any more once the account took it", async () => {
    const device = await withLine()
    device.answer(refuses(FULL))
    await device.client.syncNow()
    await tick(device)
    device.answer(answers({ status: "ok", version: 43 }, { position: 43 }))
    await device.client.syncNow()
    expect((await readTask(device))?.fields.text).toBe("mine")
    expect(await readLines(device)).toEqual([])
  })

  it("has a line for 30 days, and no longer", async () => {
    const device = await withLine()
    device.answer(refuses(FULL))
    await device.client.syncNow()
    device.setNow(NOW + 30 * DAY)
    await device.client.start()
    expect(await readLines(device)).toEqual([["mine", false]])
    device.setNow(NOW + 30 * DAY + 1)
    await device.client.start()
    expect(await readLines(device)).toEqual([])
  })

  it("stays closed when the student closed its line", async () => {
    const device = await withLine()
    device.answer(refuses(FULL))
    await device.client.syncNow()
    await device.client.closeOffer(LINE)
    await tick(device)
    device.answer(loses)
    await device.client.syncNow()
    expect(await readLines(device)).toEqual([["mine", true]])
  })
})
