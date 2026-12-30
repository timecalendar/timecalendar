import { describe, expect, it } from "vitest"
import type {
  LocalRecord,
  OfferedText,
  PageAnswer,
  Refusal,
  Snapshot,
  SyncRequest,
} from "../../../src/sync/contract"
import { applyPage } from "../../../src/sync/engine/answer"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { Draft } from "../../../src/sync/engine/draft"
import {
  createDevice,
  EVENT,
  event,
  iso,
  joined,
  live,
  MEMORY,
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

  // The account has the item by now, so its values go as edits of their own.
  it.each([
    ["the whole item, for a full account", [FULL]],
    [
      "the whole item, too large",
      [{ field: null, reason: "record_too_large" }],
    ],
    [
      "the whole item, and a field that it does not know",
      [FULL, { field: "extra", reason: "unknown_field" }],
    ],
    ["another field", [{ field: "owner", reason: "invalid" }]],
  ] as const)(
    "is offered once it loses, sent again after a refusal of %s",
    async (_, refused) => {
      const device = await withLine()
      device.answer(refuses(...refused), page(theirs(42)), loses)
      await device.client.syncNow()
      await device.client.syncNow()
      expect(device.requests.at(-1)?.changes).toContainEqual(
        expect.objectContaining({ at: null, set: { text: "mine" } }),
      )
      expect((await readTask(device))?.fields.text).toBe("theirs")
      expect(await readLines(device)).toEqual([["mine", false]])
    },
  )

  it("goes with its own time when it was typed while the account was full", async () => {
    const device = await withLine()
    device.answer(refuses(FULL), page(theirs(42)))
    await device.client.syncNow()
    await device.save([
      {
        do: "change",
        kind: "task",
        record: restoredTask,
        fields: { text: "typed" },
      },
    ])
    device.answer(answers({ status: "ok", version: 43 }, { position: 43 }))
    await device.client.syncNow()
    expect(device.requests.at(-1)?.changes).toContainEqual(
      expect.objectContaining({ at: iso(NOW), set: { text: "typed" } }),
    )
    expect((await device.read()).queue).toEqual([])
    expect((await readTask(device))?.fields.text).toBe("typed")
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

/** The other fields are taken. This one is refused alone. */
const takesAllBut =
  (name: string, refused: readonly Refusal[], version: number) =>
  ({ changes }: SyncRequest) =>
    ok(
      page({
        results: changes.map(({ id, set = {} }) =>
          name in set
            ? { id, status: "refused", refused }
            : { id, status: "ok", version },
        ),
        position: version,
      }),
    )

describe("an item that was refused whole, and that the account has by now", () => {
  it("sends a text that is still too large once, then shows it as refused", async () => {
    const TOO_LARGE: Refusal = { field: null, reason: "record_too_large" }
    const mine = event({ description: "long ".repeat(1000), location: "Lyon" })
    const at = iso(NOW - DAY)
    const creation = row({
      action: "create",
      fields: Object.keys(mine.fields),
      at,
    })
    const device = await createDevice(joined({}, [mine], [creation]))
    device.answer(
      refuses(TOO_LARGE),
      page({ records: [live(event(), 42)], position: 42 }),
      takesAllBut("description", [TOO_LARGE], 43),
    )
    for (let n = 0; n < 3; n++) await device.client.syncNow()
    const sent = device.requests.flatMap(({ changes }) => changes)
    expect(sent.filter(({ set = {} }) => "description" in set)).toMatchObject([
      { at, set: mine.fields },
      { at, set: { description: mine.fields.description } },
    ])

    // Three more syncs, and the item comes each time: the requests hold nothing.
    const before = device.requests.length
    device.answer(
      ...[44, 45, 46].map((version) =>
        page({
          records: [live(event({ location: "Lyon" }), version)],
          position: version,
        }),
      ),
    )
    for (let n = 0; n < 3; n++) await device.client.syncNow()
    const later = device.requests.slice(before)
    expect(later.map(({ changes }) => changes)).toEqual([[], [], []])
    expect(await device.client.listRefused()).toMatchObject([
      { record: EVENT, refused: [TOO_LARGE] },
    ])
    expect((await device.read()).queue).toMatchObject([
      { action: "set", fields: ["description"], at },
    ])
    expect((await device.read()).records).toMatchObject([
      { fields: mine.fields },
    ])
  })

  // The account had too many calendars. A copy of this phone sent the same one later.
  it("sends the values of a calendar, and takes the link of the account", async () => {
    const onServer = (token: string) => ({
      id: `on-server-${token}`,
      token,
      name: "L3 Info",
      schoolName: null,
      lastUpdatedAt: iso(NOW),
      createdAt: iso(NOW),
    })
    const calendar = {
      kind: "calendar",
      record: "30000000-0000-4000-8000-000000000003",
    }
    const at = iso(NOW - DAY)
    const creation = row({
      ...calendar,
      action: "create",
      fields: ["name", "visible"],
      at,
    })
    const mine = {
      ...calendar,
      fields: { name: "Mine", visible: true },
      calendar: onServer("mine"),
    }
    const inAccount = {
      ...calendar,
      fields: { name: "Later", visible: true },
      calendar: onServer("account"),
      version: 42,
    }
    const device = await createDevice(joined({}, [mine], [creation]))
    const all = { records: [inAccount], count: 1 }
    device.answer(
      refuses({ field: null, reason: "too_many_calendars" }),
      page({ ...all, position: 42 }),
      ({ changes }) =>
        ok(
          page({
            ...all,
            results: changes.map(({ id }) => ({
              id,
              status: "older" as const,
              version: 42,
            })),
            position: 42,
          }),
        ),
    )
    for (let n = 0; n < 3; n++) await device.client.syncNow()
    const [, ...sent] = device.requests.flatMap(({ changes }) => changes)
    expect(sent).toHaveLength(2)
    expect(sent).toMatchObject([
      { at, set: { name: "Mine" } },
      { at, set: { visible: true } },
    ])
    expect(sent.some((change) => "calendar" in change)).toBe(false)
    const { queue, records } = await device.read()
    expect(queue).toEqual([])
    expect(records).toMatchObject([
      { fields: inAccount.fields, calendar: { token: "account" } },
    ])
  })
})

describe("Draft.enqueue order on refusal", () => {
  it("preserves edit order in applyPage on account_full refusal after a backward clock adjustment", () => {
    const mine = event({ title: "Edited", location: "Lyon" })
    const creationId = "40000000-0000-4000-8000-000000000010"
    const editId = "40000000-0000-4000-8000-000000000011"
    const creationAt = iso(NOW + 2 * 60 * 60 * 1000)
    const editedAfterClockBack = iso(NOW)
    const creation = row({
      id: creationId,
      action: "create",
      fields: ["title", "color", "time", "location"],
      at: creationAt,
      seen: 0,
    })
    const laterEdit = row({
      id: editId,
      action: "set",
      fields: ["title"],
      at: editedAfterClockBack,
      seen: 0,
    })
    const snapshot: Snapshot = {
      revision: 1,
      memory: MEMORY,
      records: [mine],
      queue: [creation, laterEdit],
      offers: [],
      setAside: null,
      download: null,
    }

    let ids = 0
    const operations = applyPage(
      snapshot,
      {
        changes: [
          {
            id: creationId,
            kind: "personalEvent",
            record: EVENT,
            at: creationAt,
            seen: 0,
            replaces: [],
            set: mine.fields,
          },
        ],
      },
      {
        results: [
          {
            id: creationId,
            status: "refused",
            refused: [FULL],
          },
        ],
        records: [live(event({ title: "FromServer" }), 42)],
        position: 42,
        more: false,
      },
      { now: iso(NOW), newId: () => `split-${++ids}` },
    )

    const unqueued = operations.flatMap((op) =>
      op.do === "unqueue" ? op.ids : [],
    )
    const queued = operations.flatMap((op) =>
      op.do === "queue" ? [op.row] : [],
    )
    // Only the refused creation is unqueued; laterEdit stays untouched in the
    // queue with its post-clock-adjustment timestamp, and splitCreation does
    // not emit a duplicate title edit from the creation.
    expect(unqueued).toEqual([creationId])
    expect(queued.map(({ fields }) => fields)).toEqual([
      ["color"],
      ["time"],
      ["location"],
    ])
    expect(queued.every(({ at }) => at === creationAt)).toBe(true)
  })

  it("keeps Draft.queue, Draft.rowsOf and deleted-event tracking consistent on in-place enqueue", () => {
    const first = row({
      id: "row-1",
      action: "create",
      fields: ["title", "color"],
    })
    const second = row({
      id: "row-2",
      action: "set",
      fields: ["title"],
    })
    const del = row({
      id: "row-3",
      action: "delete",
      fields: [],
    })
    const draft = new Draft({
      records: [event()],
      queue: [first, second, del],
      offers: [],
    })
    const ref = { kind: "personalEvent", record: EVENT }
    const linkedTask = task("Check", TASK, EVENT)

    expect(draft.isEventDeletedHere(linkedTask)).toBe(true)

    const refusedFirst = { ...first, refused: [FULL] }
    draft.enqueue(refusedFirst)
    expect(draft.queue.map(({ id }) => id)).toEqual(["row-1", "row-2", "row-3"])
    expect(draft.rowsOf(ref).map(({ id }) => id)).toEqual([
      "row-1",
      "row-2",
      "row-3",
    ])
    expect(draft.rowsOf(ref)[0]).toBe(refusedFirst)

    // Refusing a delete row removes it from active deleted events; restoring it adds it back.
    draft.enqueue({ ...del, refused: [FULL] })
    expect(draft.isEventDeletedHere(linkedTask)).toBe(false)
    expect(draft.rowsOf(ref).map(({ id }) => id)).toEqual([
      "row-1",
      "row-2",
      "row-3",
    ])
    draft.enqueue({ ...del, refused: [] })
    expect(draft.isEventDeletedHere(linkedTask)).toBe(true)
  })
})
