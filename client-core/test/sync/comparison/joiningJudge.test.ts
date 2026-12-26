import { expect, it } from "vitest"
import type { Contents, LocalRecord } from "../../../src/sync/contract"
import { NOW, stored } from "../examples/data"
import { checkAdded } from "../simulator/joining"
import type { Dump } from "../simulator/judge"
import { SeriesRules } from "../simulator/seriesRules"
import { account, compareWith } from "./helpers"
import { createFamilies, keyOf } from "./seriesPairs"

// The judge of the scripts looks at whole families that meet. No script makes two equal
// ones, so the pairs of `seriesPairs.ts` show that it refuses nothing that is right. What
// it has to refuse is in `simulator/joining.test.ts` and `simulator/seriesRules.test.ts`.

/** The last screen says it, and this judge does not read it. */
const NOTHING: Contents = {
  calendars: [],
  personalEvents: 0,
  tasks: 0,
  subjects: 0,
  classMarks: 0,
}
const toDump = (items: readonly LocalRecord[]): Dump =>
  new Map(items.map((item) => [keyOf(item), item]))

it("lets two families meet, with all that names them", async () => {
  let renamed = 0
  for (let seed = 1; seed <= 500; seed += 1) {
    const { here, there } = createFamilies(seed)
    const { result, before, after, copy } = await compareWith(
      { records: here },
      account(
        50,
        there.map(({ kind, record, fields }, rank) =>
          stored(kind, record, rank + 1, fields),
        ),
      ),
    )
    const [was, now] = [toDump(before.records), toDump(after.records)]
    const inAccount = toDump(there)
    const check = () => {
      checkAdded(
        {
          before: { dump: was, queue: before.queue, offers: [] },
          after: { dump: now, queue: after.queue, offers: [] },
          account: inAccount,
          deleted: new Set(),
          setAside: copy && { savedAt: NOW, dump: toDump(copy) },
          earlierCopy: null,
          isCopyOver: false,
          addressOf: (token) => token,
          knows: () => true,
        },
        { contents: NOTHING, differences: result.differences },
        result.sheet,
      )
      const rules = new SeriesRules()
      rules.typed([...here, ...there])
      rules.holds("account 0", inAccount)
      rules.holds("device 0", was)
      rules.holds("device 0", now)
    }
    expect(check, `seed ${seed}`).not.toThrow()
    for (const [key, { fields }] of now) {
      const old = was.get(key)?.fields.partOf
      if (old && JSON.stringify(old) !== JSON.stringify(fields.partOf))
        renamed += 1
    }
  }
  expect(renamed).toBeGreaterThan(100)
}, 120_000)
