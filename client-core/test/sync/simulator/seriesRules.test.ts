import { describe, expect, it } from "vitest"
import type { AnyChange, Fields } from "../../../src/sync/contract"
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
      // Also when the student brought the item back: only its creation is whole.
      rules.mayCreate(0, [one])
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

  it("is a whole item with its rule only when the device may create it", async () => {
    const rules = new SeriesRules()
    const oldApp = await getOldApp()
    const creation = change("personalEvent", "event", {
      ...whole,
      repeat: rule,
    })
    const says = (device: number) => () => {
      rules.sent(device, oldApp, [creation])
    }
    rules.sent(0, oldApp, [change("personalEvent", "event", whole)])
    breaks(says(0))
    rules.mayCreate(0, [{ kind: "personalEvent", record: "another" }])
    breaks(says(0))
    rules.mayCreate(0, [{ kind: "personalEvent", record: "event" }])
    says(0)()
    breaks(says(1))
    rules.copied(0, 1)
    says(1)()
  })
})
