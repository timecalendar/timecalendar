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

/** `size` lines, as many waiting changes, and ten times as many items. */
function makeDevice(size: number) {
  let looks = 0
  const watch = <T extends RecordRef>(one: T): T =>
    Object.defineProperty({ ...one }, "kind", {
      enumerable: true,
      get: () => {
        looks += 1
        return one.kind
      },
    })
  const records: LocalRecord[] = []
  const offers: OfferedText[] = []
  const queue: QueueRow[] = []
  for (let rank = 0; rank < size; rank += 1) {
    const old = task(`text ${rank}`, `old ${rank}`)
    // Three lines of four wait for an answer: an open one, one that was brought back, and
    // one that waits only for another item with its text. The last one was closed by the
    // student. In these two, another text is there.
    const isSent = rank % 4 < 2
    const isTwice = rank % 4 === 2
    const restored = task(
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
      : task(isTwice ? `text ${rank}` : "other", `created ${rank}`)
    if (!isSent) records.push(creation)
    queue.push(
      row({
        kind: "task",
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
  return { snapshot, downloaded, getLooks: () => looks }
}
type Device = ReturnType<typeof makeDevice>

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

describe("the work to close the lines", () => {
  it.each(WORK)("grows like the data for %s", (_, work) => {
    const [small, large] = [20, 40].map((size) => {
      const device = makeDevice(size)
      work(device)
      return device.getLooks()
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
