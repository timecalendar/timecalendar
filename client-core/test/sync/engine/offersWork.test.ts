import { describe, expect, it } from "vitest"
import { compare } from "../../../src/sync/comparison"
import type {
  AnyRecord,
  LocalRecord,
  OfferedText,
  QueueRow,
  RecordRef,
  Snapshot,
} from "../../../src/sync/contract"
import { applyPage } from "../../../src/sync/engine/answer"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { Draft } from "../../../src/sync/engine/draft"
import { closeRestored } from "../../../src/sync/engine/offers"
import { iso, live, MEMORY, NOW, row, task } from "./device"

// Every page and every full download asks whether a line may close. A phone does
// it at one go, with thousands of items and the lines of 30 days, so the work must
// grow like the data and not like its square. A time would fail by chance. So
// this counts how often an item, a line or a waiting change is looked at.

const newId = () => "new"
const now = iso(NOW)

function countLooks() {
  let looks = 0
  const watch = <T extends RecordRef>(one: T): T => {
    const watched = { ...one }
    // Its texts too: many items may have the same title.
    for (const name of ["kind", "fields"] as const) {
      const value = (one as T & { fields?: unknown })[name]
      if (value === undefined) continue
      Object.defineProperty(watched, name, {
        enumerable: true,
        get: () => {
          looks += 1
          return value
        },
      })
    }
    return watched
  }
  return { watch, getLooks: () => looks }
}

/** `size` lines, as many waiting changes, and ten times as many items. */
function makeDevice(
  size: number,
  make: (text: string, record: string) => LocalRecord = task,
) {
  const { watch, getLooks } = countLooks()
  const records: LocalRecord[] = []
  const offers: OfferedText[] = []
  const queue: QueueRow[] = []
  for (let rank = 0; rank < size; rank += 1) {
    const old = make(`text ${rank}`, `old ${rank}`)
    // Three lines of four wait for an answer: an open one, one that was brought back, and
    // one that waits only for another item with its text. The last one was closed by the
    // student. In these two, another text is there.
    const isSent = rank % 4 < 2
    const isTwice = rank % 4 === 2
    const restored = make(
      isSent ? `text ${rank}` : `newer ${rank}`,
      getRestoredId(old),
    )
    records.push(restored)
    offers.push({
      ...old,
      tasks: [],
      deletedHere: false,
      offeredAt: now,
      closed: rank % 4 > 0,
      restored: rank % 4 === 1 || isTwice,
    })
    const creation = isSent
      ? restored
      : make(isTwice ? `text ${rank}` : "other", `created ${rank}`)
    if (!isSent) records.push(creation)
    queue.push(
      row({
        kind: creation.kind,
        record: creation.record,
        id: `change ${rank}`,
        action: "create",
        fields: Object.keys(creation.fields),
        at: null,
      }),
    )
  }
  for (let rank = records.length; rank < size * 10; rank += 1)
    records.push(task("quiet", `quiet ${rank}`))
  const snapshot: Snapshot = {
    revision: 1,
    memory: MEMORY,
    queue: queue.map(watch),
    records: records.map(watch),
    download: null,
    offers: offers.map(watch),
    setAside: null,
  }
  const downloaded = records
    .filter(({ record }) => record.startsWith("quiet"))
    .map((record): AnyRecord => live(record, 7))
  return { snapshot, downloaded, getLooks }
}
type Device = ReturnType<typeof makeDevice>

/**
 * `size` texts brought back, deleted elsewhere once the account did not take them. Each
 * has the line of that deletion already, so none moves.
 */
function makeGone(size: number) {
  const { watch, getLooks } = countLooks()
  const texts = Array.from({ length: size }, (_, rank) =>
    task(`text ${rank}`, `old ${rank}`),
  )
  const back = texts.map((one) => ({ ...one, record: getRestoredId(one) }))
  const toLine = (item: LocalRecord, isBack: boolean): OfferedText => ({
    ...item,
    tasks: [],
    deletedHere: false,
    offeredAt: now,
    closed: isBack,
    restored: isBack,
  })
  const creations = back.map(({ kind, record, fields }, rank) =>
    row({
      kind,
      record,
      id: `change ${rank}`,
      action: "create",
      at: null,
      fields: Object.keys(fields),
    }),
  )
  const snapshot: Snapshot = {
    revision: 1,
    memory: MEMORY,
    download: null,
    setAside: null,
    queue: creations.map(watch),
    records: back.map(watch),
    offers: [
      ...texts.map((one) => toLine(one, true)),
      ...back.map((one) => toLine(one, false)),
    ].map(watch),
  }
  return { snapshot, getLooks }
}

const WORK: readonly (readonly [string, (device: Device) => void])[] = [
  [
    "the lines alone",
    ({ snapshot }) => {
      const draft = new Draft(snapshot)
      const find = (ref: RecordRef) => draft.record(ref)?.fields
      closeRestored(draft, find, { ...snapshot, now })
      expect(draft.offers).toHaveLength(snapshot.offers.length)
    },
  ],
  [
    "a page",
    ({ snapshot }) => {
      const page = { results: [], records: [], position: 42, more: false }
      applyPage(snapshot, { changes: [] }, page, { now, newId })
    },
  ],
  [
    "a full download",
    ({ snapshot, downloaded }) => {
      const { account, epoch, position, restores } = MEMORY
      compare({
        device: snapshot,
        download: {
          account,
          epoch,
          position,
          restores,
          count: downloaded.length,
        },
        downloaded,
        account: "open",
        person: MEMORY.person,
        calendarMatches: [],
        now,
        newId,
      })
    },
  ],
]

/** Two dates of a series, or two evenings of the same sport: only the note differs. */
const sameTitle = (description: string, record: string): LocalRecord => ({
  kind: "personalEvent",
  record,
  fields: { title: "Sport", description },
})

describe("the work to close the lines", () => {
  it.each(
    [task, sameTitle].flatMap((make) =>
      WORK.map(
        ([name, work]) =>
          [
            make === task ? name : `${name}, with one title`,
            work,
            make,
          ] as const,
      ),
    ),
  )("grows like the data for %s", (_, work, make) => {
    const [small, large] = [20, 40].map((size) => {
      const device = makeDevice(size, make)
      work(device)
      return device.getLooks()
    })
    expect(small).toBeGreaterThan(0)
    expect(large).toBeLessThanOrEqual(2 * (small ?? 0))
  })

  it("grows like the data when the items of all the lines are gone", () => {
    const [small, large] = [20, 40].map((size) => {
      const { snapshot, getLooks } = makeGone(size)
      const draft = new Draft({ ...snapshot, queue: [], records: [] })
      const notTaken = new Map(
        snapshot.queue.map((one) => [one.id, one.fields]),
      )
      closeRestored(draft, () => undefined, { ...snapshot, notTaken, now })
      expect(draft.offers).toHaveLength(size)
      return getLooks()
    })
    expect(small).toBeGreaterThan(0)
    expect(large).toBeLessThanOrEqual(2 * (small ?? 0))
  })

  it("is nothing on a device without a line", () => {
    const { snapshot, getLooks } = makeDevice(20)
    const draft = new Draft({ ...snapshot, offers: [] })
    const before = getLooks()
    closeRestored(draft, () => undefined, { ...snapshot, offers: [], now })
    expect(getLooks()).toBe(before)
  })
})
