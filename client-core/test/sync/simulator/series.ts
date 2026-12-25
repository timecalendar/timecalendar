import type { DateOf, Repeat } from "../../../src/events"
import type {
  Edit,
  Fields,
  KindName,
  LocalRecord,
} from "../../../src/sync/contract"
import { getDerivedId } from "../../../src/sync/engine"

// What a student does with an event that repeats, as plain records
// (docs/projects/repeating-events/design.md). The apps write none of it yet.

/** For `KIND_CHOICES`, which has them after the kinds of format 1. */
export const SERIES = 6
export const CHANGED_DATE = 7
export const DATE_MARK = 8
export const SERIES_CHOICES = [
  {
    kind: "personalEvent",
    fields: ["repeat", "title", "color", "time"],
    having: "repeat",
  },
  {
    kind: "personalEvent",
    fields: ["title", "location", "time"],
    having: "partOf",
  },
  { kind: "dateMark", fields: ["hidden"] },
] as const satisfies readonly {
  kind: KindName
  fields: readonly string[]
  having?: string
}[]

/** The dates that the students change and hide: few, so that they meet. */
export const DAYS = ["2026-10-08", "2026-10-09", "2026-10-10"] as const

/** The number of `add` that makes a changed date repeat. */
export const REPEATS_CHANGED_DATE = 5
/** The one that makes a plain event repeat. No random script draws it by itself. */
export const REPEATS_PLAIN_EVENT = 6

const DAY = 24 * 60 * 60 * 1000
/** Every day, until a day that no other rule has, but for the parts of a series cut in two. */
export const ruleOf = (n: number): Repeat => ({
  from: "2026-10-01",
  shift: 0,
  every: 1,
  unit: "day",
  weekdays: null,
  until: new Date(Date.UTC(2026, 10, 1) + n * DAY).toISOString().slice(0, 10),
  zone: "Europe/Paris",
})

export const markOf = ({ event, day }: DateOf) =>
  getDerivedId("dateMark", event, day)
export const changedDateOf = ({ event, day }: DateOf) =>
  getDerivedId("changedDate", event, day)

/** The first series of the family names the dates, also after it was cut in two. */
const nameOf = ({ record, fields }: LocalRecord, day: string): DateOf => ({
  event: (fields.partOf as DateOf | null | undefined)?.event ?? record,
  day,
})
const isSeries = ({ kind, fields }: LocalRecord) =>
  kind === "personalEvent" && Boolean(fields.repeat)
const isChangedDate = ({ kind, fields }: LocalRecord) =>
  kind === "personalEvent" && Boolean(fields.partOf) && !fields.repeat

type Hand = {
  /** A new value for this field, that nobody typed before. */
  readonly value: (field: string) => Fields[string]
  readonly newId: () => string
}

/** Hides one date of a series. Nothing when this device hides it already. */
function hide(records: readonly LocalRecord[], date: DateOf): Edit[] {
  const [kind, record] = ["dateMark", markOf(date)] as const
  const present = records.find(
    (one) => one.kind === kind && one.record === record,
  )
  if (!present)
    return [{ do: "create", kind, record, fields: { date, hidden: true } }]
  return present.fields.hidden === true
    ? []
    : [{ do: "change", kind, record, fields: { hidden: true } }]
}

/** One tap: a new series, a series cut in two, a changed date or a hidden one. */
export function addOfSeries(
  { kind, having }: { readonly kind: KindName; readonly having?: string },
  records: readonly LocalRecord[],
  n: number,
  { value, newId }: Hand,
): readonly Edit[] {
  const all = records.filter(isSeries)
  const series = all[n % (all.length || 1)]
  const own = () => ({
    title: value("title"),
    color: value("color"),
    time: value("time"),
  })
  const [changed] = records.filter(isChangedDate)
  // It begins a family of its own, and no longer replaces its date (D03).
  if (having === "repeat" && changed && n === REPEATS_CHANGED_DATE) {
    const fields = { repeat: value("repeat"), partOf: null }
    return [{ do: "change", kind, record: changed.record, fields }]
  }
  const plain = records.find(
    (one) =>
      one.kind === "personalEvent" && !one.fields.repeat && !one.fields.partOf,
  )
  if (having === "repeat" && plain && n === REPEATS_PLAIN_EVENT) {
    const fields = { repeat: value("repeat") }
    return [{ do: "change", kind, record: plain.record, fields }]
  }
  if (having === "repeat" && (!series || n % 3 > 0)) {
    const fields = { ...own(), repeat: value("repeat") }
    return [{ do: "create", kind, record: newId(), fields }]
  }
  if (!series) return []
  const day = DAYS[Math.floor(n / 2) % DAYS.length] ?? DAYS[0]
  const date = nameOf(series, day)
  // "This event and the following ones": the first series is not touched. The new one has
  // its rule from this date on, so it ends with it (D03).
  if (having === "repeat") {
    const rule = series.fields.repeat as Repeat
    // The first date of a part cut earlier may come after this one.
    const from = rule.from > day ? rule.from : day
    const partOf = { ...date, day: from }
    const fields = { ...own(), repeat: { ...rule, from }, partOf }
    return [{ do: "create", kind, record: newId(), fields }]
  }
  if (kind === "dateMark") return hide(records, date)
  // The computed id may be the one of a deleted event, which never comes back.
  const isMarked = records.some(({ record }) => record === markOf(date))
  const record = isMarked ? newId() : changedDateOf(date)
  if (records.some((one) => one.record === record)) return []
  return [
    { do: "create", kind, record, fields: { ...own(), partOf: date } },
    ...hide(records, date),
  ]
}
