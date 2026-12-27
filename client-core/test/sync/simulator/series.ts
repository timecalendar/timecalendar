import type { DateOf, Repeat } from "../../../src/events"
import type {
  Edit,
  Fields,
  KindName,
  LocalRecord,
} from "../../../src/sync/contract"
import { getDerivedId } from "../../../src/sync/engine"
import { toText } from "./toText"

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

/** An event of the family of this mark is there. */
export function hasFamily(
  dump: ReadonlyMap<string, LocalRecord>,
  { date }: LocalRecord["fields"],
): boolean {
  const event = (date as DateOf | undefined)?.event
  return [...dump.values()].some(
    ({ kind, record, fields }) =>
      kind === "personalEvent" &&
      (record === event || (fields.partOf as DateOf | null)?.event === event),
  )
}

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

type Change = Extract<Edit, { do: "change" }>

/** What a changed date takes from its series. `time` stands for its hour there. */
const COPIED = ["title", "color", "time", "location", "description"]
const copyOf = ({ fields }: LocalRecord): Fields =>
  Object.fromEntries(
    Object.entries(fields).filter(([name]) => COPIED.includes(name)),
  )

/**
 * A new title of a series is also the one of its changed dates, but for those that have
 * another one. Nobody typed it there, so it is written as a repair.
 */
export function followSeries(
  edit: Edit,
  records: readonly LocalRecord[],
): readonly Change[] {
  if (edit.do !== "change") return []
  const { kind, record } = edit
  const series = records.find((one) => isSeries(one) && one.record === record)
  if (!series) return []
  const { event } = nameOf(series, "")
  return records.filter(isChangedDate).flatMap((one): readonly Change[] => {
    if ((one.fields.partOf as DateOf).event !== event) return []
    const fields = Object.fromEntries(
      Object.entries(edit.fields).filter(
        ([name]) =>
          COPIED.includes(name) &&
          toText(one.fields[name] ?? null) ===
            toText(series.fields[name] ?? null),
      ),
    )
    if (Object.keys(fields).length === 0) return []
    return [{ do: "change", kind, record: one.record, fields, isRepair: true }]
  })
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
    const fields = { partOf: null, repeat: value("repeat") }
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
  // The student changes one field. The others only fill, so two devices that change the
  // same date keep both.
  const typed = n % 2 === 0 ? "title" : "time"
  const copy = { ...copyOf(series), partOf: date, repeat: null }
  return [
    { do: "create", kind, record, fields: copy, isRepair: true },
    { do: "change", kind, record, fields: { [typed]: value(typed) } },
    ...hide(records, date),
  ]
}
