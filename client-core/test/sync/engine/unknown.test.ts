import { describe, expect, it } from "vitest"
import type { AnyRecord } from "../../../src/sync/contract"
import { createDevice, event, EVENT, FIELDS, joined, page, row } from "./device"

// Changes that only an update of the app can send: they wait, and hide nothing that
// the student can do something about.

const held = (field: string) =>
  row({ id: `held-${field}`, fields: [field], at: null })
const DESCRIPTION = "Bring the card"
const RECORDS = [event({ later: "typed", description: DESCRIPTION })]
const refused = row({
  id: "refused",
  fields: ["description"],
  refused: [{ field: "description", reason: "too_long" }],
})
const typed = row({ id: "typed", fields: ["title"] })

describe("the state, when a change waits for an update", () => {
  it.each([
    { with: "nothing else", rows: [], status: "waiting", waiting: 1 },
    {
      with: "a refused one",
      rows: [refused],
      status: "itemsRefused",
      waiting: 1,
    },
    {
      with: "a refused one and one to send",
      rows: [refused, typed],
      status: "waiting",
      waiting: 1,
    },
  ])("with $with is $status", async ({ rows, status, waiting }) => {
    const device = await createDevice(
      joined({}, RECORDS, [held("later"), ...rows]),
    )
    await device.client.start()
    expect(device.client.getState()).toMatchObject({
      status,
      waiting,
      refused: rows.includes(refused) ? 1 : 0,
    })
  })
})

it("asks the server once at each sync, and names the item to who signs out", async () => {
  const rows = [held("later"), held("laterToo")]
  const records = [event({ later: "typed", laterToo: 1 })]
  const device = await createDevice(joined({}, records, rows))
  device.answer(page(), page())
  const { state } = await device.client.syncNow()
  expect(state).toMatchObject({ status: "waiting", waiting: 1 })
  expect(device.requests).toHaveLength(1)
  await device.client.syncNow()
  expect(device.requests).toHaveLength(2)
  expect(device.requests.flatMap(({ changes }) => changes)).toEqual([])
  expect((await device.read()).queue).toEqual(rows)
  expect(await device.client.prepareSignOut()).toMatchObject({
    count: 1,
    waiting: [{ kind: "personalEvent", record: EVENT }],
  })
})

it.each([
  { value: "typed", offers: [{ record: EVENT, fields: { later: "typed" } }] },
  { value: null, offers: [] },
])(
  "offers the event of a value that waits, $value, when a page deletes it",
  async ({ value, offers }) => {
    const device = await createDevice(
      joined({}, [event({ later: value })], [held("later")]),
    )
    device.answer(
      page({
        records: [
          { kind: "personalEvent", record: EVENT, version: 9, deleted: true },
        ],
      }),
    )
    await device.client.syncNow()
    const after = await device.read()
    expect(after.queue).toEqual([])
    expect(after.records).toEqual([])
    expect(after.offers).toMatchObject(offers)
    expect(after.offers).toHaveLength(offers.length)
  },
)

it("changes nothing when a deletion says the version of each value", async () => {
  const [own, typed] = [event({ description: DESCRIPTION }), { title: "Typed" }]
  const discarded = { ...FIELDS, title: "There" }
  const versions = Object.keys(discarded).map((name) => [name, 8] as const)
  const answers: Pick<AnyRecord, "discardedVersions">[] = [
    {},
    { discardedVersions: Object.fromEntries(versions) },
  ]
  const outcomes = answers.map(async (more) => {
    const waiting = row({ id: "waiting", fields: ["title"] })
    const device = await createDevice(
      joined({}, [{ ...own, fields: { ...own.fields, ...typed } }], [waiting]),
    )
    const deletion = { kind: "personalEvent", record: EVENT, version: 9 }
    device.answer(
      page({ records: [{ ...deletion, deleted: true, discarded, ...more }] }),
    )
    await device.client.syncNow()
    const { records, queue, offers } = await device.read()
    return { records, queue, offers, state: device.client.getState() }
  })
  const [before, after] = await Promise.all(outcomes)
  expect(before?.offers).toHaveLength(1)
  expect(after).toEqual(before)
})

it("offers the value that waits beside the one of the account", async () => {
  const device = await createDevice(
    joined({}, [event({ later: "here" })], [held("later")]),
  )
  const discarded = { ...FIELDS, later: "there" }
  const deletion = { kind: "personalEvent", record: EVENT, version: 9 }
  device.answer(page({ records: [{ ...deletion, deleted: true, discarded }] }))
  await device.client.syncNow()
  const { offers } = await device.read()
  const values = offers.map(({ fields }) => fields["later"])
  expect(new Set(values)).toEqual(new Set(["here", "there"]))
  expect(offers).toHaveLength(2)
})
