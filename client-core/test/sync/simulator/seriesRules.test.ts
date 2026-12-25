import { describe, expect, it } from "vitest"
import type {
  AnyChange,
  Fields,
  LocalRecord,
  QueueRow,
} from "../../../src/sync/contract"
import { getRestoredId } from "../../../src/sync/engine/derivedIds"
import { getOldApp, NEW_APP, STORING_APP } from "./apps"
import { type Dump, Violation } from "./judge"
import { markOf } from "./series"
import { SeriesRules } from "./seriesRules"

// The scripts show that these rules find the planted bugs. Here, what each of them
// refuses and accepts, one at a time.

const date = { event: "series", day: "2027-01-04" } as const
const rule = {
  from: "2027-01-04",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
}
const whole = { title: "Tennis", color: "#ff0000", time: { day: "2027-01-04" } }

const dumpOf = (kind: string, record: string, fields: Fields) =>
  new Map([[`${kind}/${record}`, { kind, record, fields }]]) as unknown as Dump
const change = (
  kind: string,
  record: string,
  set: Fields,
  at: string | null = null,
) => ({ id: "change", kind, record, at, set }) as unknown as AnyChange
/** What waits on the device for this change, when it creates its item. */
const rowOf = ({ id, kind, record, set = {} }: AnyChange): QueueRow => ({
  id,
  kind,
  record,
  action: "create",
  fields: Object.keys(set),
  at: null,
  seen: 0,
  replaces: [],
  accepted: null,
  refused: [],
})
const breaks = (test: () => void) => expect(test).toThrow(Violation)

describe("what a device or an account holds", () => {
  it("is a value that was typed in the same field of the same kind", () => {
    const rules = new SeriesRules()
    const holds = (kind: string, fields: Fields) => () => {
      rules.holds("device 0", dumpOf(kind, "event", fields))
    }
    breaks(holds("personalEvent", { repeat: rule }))
    rules.typed([{ kind: "personalEvent", fields: { repeat: rule } }])
    holds("personalEvent", { repeat: rule })()
    breaks(holds("personalEvent", { repeat: { ...rule, every: 2 } }))
    breaks(holds("personalEvent", { partOf: date }))
    rules.typed([{ kind: "dateMark", fields: { date, hidden: true } }])
    // The date of a mark is not the name in a changed date.
    breaks(holds("personalEvent", { partOf: date }))
  })

  // PostgreSQL gives the parts of a rule back in an order of its own.
  it("is the same rule whatever the order of its parts, but for its days", () => {
    const rules = new SeriesRules()
    const holds = (repeat: Fields[string]) => () => {
      const fields = { ...whole, repeat }
      rules.holds("device 0", dumpOf("personalEvent", "event", fields))
    }
    const typed = { ...rule, weekdays: [1, 4] }
    rules.typed([{ kind: "personalEvent", fields: { repeat: typed } }])
    holds(Object.fromEntries(Object.entries(typed).toReversed()))()
    breaks(holds({ ...typed, weekdays: [4, 1] }))
  })

  it.each(["repeat", "partOf"])("may be %s cleared, once it was", (field) => {
    const rules = new SeriesRules()
    const holds = () => {
      const fields = { ...whole, [field]: null }
      rules.holds("device 0", dumpOf("personalEvent", "event", fields))
    }
    breaks(holds)
    rules.typed([{ kind: "personalEvent", fields: { [field]: null } }])
    holds()
  })

  const BACK = getRestoredId({ kind: "personalEvent", record: "series" })
  const start = { event: "series", day: "2027-01-04" }
  const day = "2027-01-11"
  const event = (record: string, fields: Fields): LocalRecord => ({
    kind: "personalEvent",
    record,
    fields,
  })
  const mark = (series: string, hidden = day): LocalRecord => {
    const name = { event: series, day: hidden }
    const fields = { date: name, hidden: true }
    return { kind: "dateMark", record: markOf(name), fields }
  }
  const holding =
    (rules: SeriesRules, where = "device 0") =>
    (...items: readonly LocalRecord[]) => {
      rules.holds(
        where,
        new Map(items.map((item) => [`${item.kind}/${item.record}`, item])),
      )
    }

  it("may name the family that nobody typed, when a series came back", () => {
    const rules = new SeriesRules()
    const holds = holding(rules)
    rules.typed([event("", { repeat: rule }), event("", { repeat: null })])
    const back = event(BACK, { repeat: rule, partOf: start })
    // No series of this name was ever there.
    breaks(() => holds(back))
    holds(event("series", { repeat: rule }))
    holds(back)
    // Once more: it still names the first one.
    const record = getRestoredId(back)
    holds({ ...back, record })
    breaks(() => holds({ ...back, record: "another" }))
    const other = { ...start, day: "2027-01-05" }
    breaks(() => holds(event(BACK, { repeat: rule, partOf: other })))
    breaks(() => holds(event(BACK, { repeat: null, partOf: start })))
  })

  /** Two series of the same days. The student named one date of the first of them. */
  const typeBoth = (named: LocalRecord, repeat: Fields = rule) => {
    const rules = new SeriesRules()
    const first = event("series", { repeat })
    const same = event("same", { repeat: rule })
    rules.typed([first, same, named, event("", { repeat: null })])
    holding(rules, "account 0")(same)
    const holds = holding(rules)
    holds(first, named)
    return { holds, first, same }
  }
  const changed = (series: string, named = day) =>
    event("date", { repeat: null, partOf: { event: series, day: named } })

  it("may give a date the name of the family that its own one met", () => {
    const { holds, same } = typeBoth(changed("series"))
    holds(same, changed("same"))
    breaks(() => holds(same, changed("same", "2027-01-12")))
    // The student changed that date, and did not hide it.
    breaks(() => holds(same, mark("same")))
  })

  it("may give a mark the name of the family that its own one met", () => {
    const { holds, same } = typeBoth(mark("series"))
    holds(same, mark("same"))
    breaks(() => holds(same, changed("same")))
  })

  it("moves the name as many days as the series was moved", () => {
    const moved = changed("series", "2027-01-10")
    const { holds, same } = typeBoth(moved, { ...rule, shift: 1 })
    holds(same, changed("same"))
    breaks(() => holds(same, changed("same", "2027-01-10")))
  })

  it("gives no date to a family that only repeats on the same days", () => {
    for (const named of [changed, mark]) {
      const { holds, first, same } = typeBoth(named("series"))
      holds(first, same, named("series"))
      breaks(() => holds(first, same, named("same")))
    }
    // The account has the other one, and this device never took it.
    const { holds, first } = typeBoth(changed("series"))
    breaks(() => holds(first, changed("same")))
  })

  it("gives no date to a series with other days, or that begins no family", () => {
    const longer = event("other", { repeat: { ...rule, every: 2 } })
    const later = event("other", {
      repeat: rule,
      partOf: { event: "third", day },
    })
    const third = event("third", { repeat: rule })
    const next = "2027-01-18"
    for (const items of [[longer], [third, later]]) {
      const rules = new SeriesRules()
      const first = event("series", { repeat: rule })
      rules.typed([
        first,
        changed("series", next),
        ...items,
        event("", { repeat: null }),
      ])
      const holds = holding(rules)
      // The third one is there from the start: nothing takes the place of the first.
      holds(first, changed("series", next), ...items.slice(0, -1))
      holds(...items)
      breaks(() => holds(...items, changed("other", next)))
      breaks(() => holds(...items, changed("third", next)))
    }
  })

  it("is never half of a mark, nor a mark under another id", () => {
    const rules = new SeriesRules()
    rules.typed([{ kind: "dateMark", fields: { date, hidden: true } }])
    const holds = (record: string, fields: Fields) => () => {
      rules.holds("device 0", dumpOf("dateMark", record, fields))
    }
    holds(markOf(date), { date, hidden: true })()
    breaks(holds(markOf(date), { date }))
    breaks(holds(markOf(date), { hidden: true }))
    breaks(holds("another", { date, hidden: true }))
  })
})

describe("what an app says", () => {
  const repairs = [
    change("personalEvent", "event", { repeat: rule }),
    change("personalEvent", "event", { partOf: date }),
    change("dateMark", markOf(date), { hidden: true }),
    change("dateMark", markOf(date), { date, hidden: true }),
  ]

  it.each(repairs)(
    "is never $set, from before repeating events",
    async (one) => {
      const rules = new SeriesRules()
      const oldApp = await getOldApp()
      // Also as part of the change that creates an item: only the whole item may go.
      rules.mayCreate([rowOf(one)], [])
      breaks(() => rules.sent(0, oldApp, [one]))
      rules.sent(0, STORING_APP, [one])
      rules.sent(0, NEW_APP, [one])
    },
  )

  it("is only given back by the version that stores them", () => {
    const rules = new SeriesRules()
    const typed = change(
      "personalEvent",
      "event",
      { repeat: rule },
      "2027-01-04",
    )
    breaks(() => rules.sent(0, STORING_APP, [typed]))
    rules.sent(0, NEW_APP, [typed])
  })

  const series = { ...whole, repeat: rule }
  const item = { kind: "personalEvent", record: "event", fields: series }
  const creation = change("personalEvent", "event", series)

  it("is a whole item with its rule only in the change that created it", async () => {
    const rules = new SeriesRules()
    const oldApp = await getOldApp()
    const says = (one: AnyChange) => () => {
      rules.sent(0, oldApp, [one])
    }
    says(change("personalEvent", "event", whole))()
    breaks(says(creation))
    rules.mayCreate([rowOf({ ...creation, id: "another" })], [item])
    breaks(says(creation))
    rules.mayCreate([rowOf(creation)], [item])
    says(creation)()
    // The answer was lost, or a copy of the device sends it too.
    says(creation)()
    // Sent again after a refusal, then once more.
    says({ ...creation, id: "second", replaces: ["change"] })()
    says({ ...creation, id: "third", replaces: ["change", "second"] })()
    // A repair of the same item, later or in another account.
    breaks(says({ ...creation, id: "repair" }))
  })

  it.each(["title", "color", "time"])(
    "is no creation without its %s",
    async (name) => {
      const rules = new SeriesRules()
      const oldApp = await getOldApp()
      rules.mayCreate([rowOf(creation)], [item])
      const { [name]: _, ...set } = series as Fields
      breaks(() => rules.sent(0, oldApp, [{ ...creation, set }]))
    },
  )

  it("is all that a creation has of a series, until the account has the item", async () => {
    const oldApp = await getOldApp()
    const changedDate = { ...item, fields: { ...whole, partOf: date } }
    for (const app of [oldApp, STORING_APP, NEW_APP])
      for (const one of [item, changedDate]) {
        const rules = new SeriesRules()
        rules.mayCreate([rowOf(creation)], [one])
        const says =
          (set: Fields, id = "change", inAccount: readonly string[] = []) =>
          () => {
            const change = { ...creation, id, set, replaces: ["change"] }
            rules.sent(0, app, [change], new Set(inAccount))
          }
        breaks(says(whole))
        says(one.fields)()
        // The title was refused, and corrected.
        rules.mayCreate([rowOf({ ...creation, id: "again" })], [])
        breaks(says(whole, "again"))
        says(one.fields, "again")()
        // A copy of the device brought it first, but for the rule.
        breaks(says(whole, "third", ["personalEvent/another"]))
        says(whole, "third", ["personalEvent/event"])()
      }
  })

  it("is the same as the first time when the answer was lost", () => {
    for (const fields of [series, { ...whole, partOf: date }]) {
      const rules = new SeriesRules()
      const inAccount = new Set(["personalEvent/event"])
      const says = (set: Fields, id: string) => () => {
        rules.sent(0, NEW_APP, [{ ...creation, id, set }], inAccount)
      }
      says(fields, "change")()
      says(fields, "change")()
      // The title was typed since, the rule never leaves.
      says({ ...fields, title: "Padel" }, "change")()
      breaks(says(whole, "change"))
      says(whole, "another")()
    }
  })

  it("is what waited when a newer app was taken back, and no more", async () => {
    const oldApp = await getOldApp()
    const rules = new SeriesRules()
    rules.takenBack([rowOf(creation)])
    breaks(() => rules.sent(0, oldApp, [{ ...creation, set: whole }]))
    rules.sent(0, oldApp, [creation])
    // The older app queued this one itself, when it joined an account.
    const joined = { ...creation, id: "joined" }
    rules.takenBack([rowOf({ ...joined, set: whole })])
    breaks(() => rules.sent(0, oldApp, [joined]))
    rules.sent(0, oldApp, [{ ...joined, set: whole }])
  })

  it("is not asked of a creation when an edit of its own has it", () => {
    const rules = new SeriesRules()
    const row = { ...rowOf(creation), fields: Object.keys(whole) }
    const edit = { ...row, id: "edit", action: "set", fields: ["repeat"] }
    rules.mayCreate([row, edit as QueueRow], [item])
    rules.sent(0, STORING_APP, [{ ...creation, set: whole }])
  })
})
