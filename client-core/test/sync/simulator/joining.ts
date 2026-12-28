import type { DateOf, Repeat } from "../../../src/events"
import type {
  Contents,
  Fields,
  JoiningSheet,
  JoinResult,
  Json,
  LocalRecord,
  OfferedText,
  QueueRow,
} from "../../../src/sync/contract"
import {
  getDerivedId,
  getRestoredId,
} from "../../../src/sync/engine/derivedIds"
import { getEarlierId, getFreeId } from "../../../src/sync/engine/earlierOffers"
import { type Dump, Violation } from "./judge"
import { hasFamily } from "./series"
import { toText as toJson } from "./toText"

// What D04 promises to a device that joins an account, checked at each joining of
// each script. Written from the decision: it shares no code with the comparison.

/** What a device holds at one moment. */
export type Holding = {
  readonly dump: Dump
  readonly queue: readonly QueueRow[]
  readonly offers: readonly OfferedText[]
}

/** The copy set aside: what the student would put back, and since when. */
export type Copy = {
  readonly savedAt: string
  readonly dump: Dump
}

export type Joining = {
  /** The device before the last answer of the student. */
  readonly before: Holding
  readonly after: Holding
  /** The account that was downloaded. */
  readonly account: Dump
  /** The items whose deletion the account remembers. */
  readonly deleted: ReadonlySet<string>
  /** Null when there is none. */
  readonly setAside: Copy | null
  /** The copy of an earlier joining, before this one. */
  readonly earlierCopy: Copy | null
  /** Its 30 days are over: the app erases it at its next start. */
  readonly isCopyOver: boolean
  readonly addressOf: (token: string) => string
  /**
   * An app from before sends no field that it does not know. The value waits for its
   * update, so it asks before it joins. It never says that two events are the same
   * when the one of the device has such a value: a cleared field is none.
   */
  readonly knows: (kind: string, field: string) => boolean
}

type OfferedItem = Pick<OfferedText, "kind" | "record" | "fields">

/** What takes an item off a device without the engine being wrong. */
export type GoneBy = "damaged" | "setAside" | "deleted"

const fail = (message: string): never => {
  throw new Violation("JOIN", message)
}
const encode = (value: unknown) => toJson(value ?? null)

/** Written by the school or by the app. The owner has a check of its own. */
const NOT_TYPED = new Set(["rawTitle", "class", "position", "owner", "date"])
/**
 * A student wrote it, and may have cleared or unticked it. With `partOf`: other dates
 * show without it.
 */
const isWritten = ([field]: readonly [string, Json]) => !NOT_TYPED.has(field)
/** A student would miss it. */
const isTyped = ([field, value]: readonly [string, Json]) =>
  isWritten([field, value]) &&
  field !== "partOf" &&
  value !== null &&
  value !== "" &&
  value !== false
const hasTyped = (fields: Fields) => Object.entries(fields).some(isTyped)

/**
 * An emptied subject or mark says nothing, nor does the mark of a date, which is sent
 * without a question. The others are made by the student.
 */
const saysSomething = ({ kind, fields }: LocalRecord) =>
  kind !== "dateMark" &&
  (!["subject", "classMark"].includes(kind) || hasTyped(fields))

const holdsUnknown = ({ kind, fields }: LocalRecord, knows: Joining["knows"]) =>
  Object.entries(fields).some(
    ([name, value]) => value !== null && !knows(kind, name),
  )

const eventOf = ({ kind, fields }: LocalRecord) => {
  const owner = kind === "task" ? fields.owner : null
  const { personalEvent } = (owner ?? {}) as { personalEvent?: string }
  return personalEvent === undefined ? null : `personalEvent/${personalEvent}`
}

type Event = Pick<LocalRecord, "record" | "fields">
const DAY = 24 * 60 * 60 * 1000
const partOf = ({ fields }: Pick<LocalRecord, "fields">) =>
  fields.partOf as DateOf | null | undefined
const ruleOf = ({ fields }: Pick<LocalRecord, "fields">) =>
  fields.repeat as Repeat | null | undefined

/** The date that an event replaces or starts from. A first series names none. */
export function placeOf(event: Event): DateOf | null {
  const rule = ruleOf(event)
  const named = partOf(event) ?? null
  if (named || !rule) return named
  const start = Date.parse(rule.from) - rule.shift * DAY
  const day = new Date(start).toISOString().slice(0, 10)
  return { event: event.record, day }
}

const knowsFamily = (dump: Dump, family: string | undefined) =>
  [...dump.values()].some(
    (one) =>
      (placeOf(one) ?? (one.fields.date as DateOf | undefined))?.event ===
      family,
  )

/** The only series of a side that starts on the first day of its family. */
export function isBeginning(event: Event, dump: Dump): boolean {
  const place = placeOf(event)
  if (!place || !ruleOf(event)) return false
  return [...dump.values()].every((one) => {
    if (one.record === event.record || !ruleOf(one)) return true
    const other = placeOf(one)
    return other?.event !== place.event || other.day > place.day
  })
}

/** What the names of a family of the device are, once it met one of the account. */
type Family = {
  readonly from: string
  readonly to: string
  readonly days: number
}

/** The families of these pairs, each an event of the device and the one that it met. */
const findFamilies = (
  pairs: readonly (readonly [was: Event, now: Event])[],
  here: Dump,
): Family[] =>
  pairs.flatMap(([was, now]) => {
    const [from, to] = [placeOf(was), placeOf(now)]
    if (!from || !to || !isBeginning(was, here)) return []
    const days = (ruleOf(was)?.shift ?? 0) - (ruleOf(now)?.shift ?? 0)
    return [{ from: from.event, to: to.event, days }]
  })

export const moveDay = ({ day }: Pick<DateOf, "day">, days: number) =>
  new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10)
export const moveRule = (rule: Repeat, days: number): Repeat => ({
  ...rule,
  shift: rule.shift - days,
})

/** What names one of these families has the name of the account, and stays on its days. */
function nameNow(item: OfferedItem, families: readonly Family[]): Fields {
  const { kind, fields } = item
  const isMark = kind === "dateMark"
  const place = isMark
    ? (fields.date as DateOf | undefined)
    : kind === "personalEvent"
      ? placeOf(item)
      : null
  const family = families.find(({ from }) => from === place?.event)
  if (!place || !family) return fields
  const rule = ruleOf({ fields })
  return {
    ...fields,
    [isMark ? "date" : "partOf"]: {
      event: family.to,
      day: moveDay(place, family.days),
    },
    ...(rule && { repeat: moveRule(rule, family.days) }),
  }
}

/** An event, and what the device or the account holds with it. */
type Held = readonly [event: Event, dump: Dump]

/**
 * An event typed twice: title, start, end, place and rule. Two series that begin families
 * which the other side does not know have names of their own, and may have been moved to
 * their days. The other names are compared as they are: see `nameNow`.
 */
function isSameEvent([a, here]: Held, [b, there]: Held): boolean {
  const areApart =
    isBeginning(a, here) &&
    isBeginning(b, there) &&
    !knowsFamily(there, placeOf(a)?.event) &&
    !knowsFamily(here, placeOf(b)?.event)
  const [one, other] = [a, b].map((event) => {
    const { title, time, location, repeat } = event.fields
    return encode([
      title ?? "",
      time ?? null,
      location ?? "",
      areApart ? { ...ruleOf(event), shift: 0 } : (repeat ?? null),
      areApart ? null : placeOf(event),
    ])
  })
  return one === other
}

export const hasSameDescription = (a: Event, b: Event) =>
  encode(a.fields.description ?? "") === encode(b.fields.description ?? "")
export const canMeet = (a: Held, b: Held) =>
  isSameEvent(a, b) &&
  (hasSameDescription(a[0], b[0]) ||
    !a[0].fields.description ||
    !b[0].fields.description)

/** Two events that met are in one place, the one of the account: nothing is lost. */
const isPlace = (key: string, now: LocalRecord, name: string, value: Json) =>
  key !== `${now.kind}/${now.record}` &&
  (name === "partOf" || (name === "repeat" && value !== null))

export const isSameDump = (a: Dump, b: Dump): boolean => {
  const encodeDump = (dump: Dump) =>
    encode(
      [...dump]
        .toSorted(([first], [second]) => (first < second ? -1 : 1))
        .map(([key, { fields, calendar }]) => [
          key,
          Object.entries(fields).toSorted(([x], [y]) => (x < y ? -1 : 1)),
          calendar?.token,
        ]),
    )
  return encodeDump(a) === encodeDump(b)
}

/** The item of this account that an item of the device is, or becomes. */
function findIn(
  dump: Dump,
  key: string,
  item: LocalRecord,
  addressOf: Joining["addressOf"],
): LocalRecord | null {
  const same = dump.get(key)
  if (same) return same
  const { calendar } = item
  for (const other of dump.values()) {
    if (other.kind !== item.kind) continue
    const isSameCalendar =
      calendar &&
      other.calendar &&
      addressOf(calendar.token) === addressOf(other.calendar.token)
    if (isSameCalendar) return other
  }
  return null
}

/**
 * Two equal events here never meet the same event of the account: one stays. The series
 * that begin their family meet first, then what has the name of the account since.
 */
function meetEvents({
  before,
  account,
  deleted,
  knows,
}: Pick<Joining, "before" | "account" | "deleted" | "knows">) {
  const met = new Map<string, LocalRecord>()
  const eventsOf = (dump: Dump, other: Dump) =>
    [...dump].filter(
      ([key, { kind }]) => kind === "personalEvent" && !other.has(key),
    )
  const free = eventsOf(account, before.dump).map(([, item]) => item)
  const here = eventsOf(before.dump, account).filter(
    ([key, item]) => !deleted.has(key) && !holdsUnknown(item, knows),
  )
  const meetNow = (families: readonly Family[]) => {
    // Equal descriptions first.
    for (const matches of [hasSameDescription, () => true])
      for (const [key, item] of here) {
        const now = { ...item, fields: nameNow(item, families) }
        const index = met.has(key)
          ? -1
          : free.findIndex(
              (one) =>
                canMeet([now, before.dump], [one, account]) &&
                matches(item, one),
            )
        const [found] = index < 0 ? [] : free.splice(index, 1)
        if (found) met.set(key, found)
      }
  }
  meetNow([])
  const families = findFamilies(
    here.flatMap(([key, item]) => {
      const now = met.get(key)
      return now ? [[item, now] as const] : []
    }),
    before.dump,
  )
  if (families.length > 0) meetNow(families)
  return { met, families }
}

/** The id of a mark is made from the name of its date. */
function getKeyNow(item: LocalRecord, families: readonly Family[]): string {
  const { kind, record } = item
  const fields = nameNow(item, families)
  if (kind !== "dateMark" || fields === item.fields) return `${kind}/${record}`
  const { event, day } = fields.date as DateOf
  return `${kind}/${getDerivedId(kind, event, day)}`
}

/** The item of `there` that each item of the device is, or becomes. */
function meet(
  joining: Pick<Joining, "before" | "deleted" | "addressOf" | "knows">,
  there: Dump,
): ReadonlyMap<string, LocalRecord> {
  const { before, addressOf } = joining
  const { met, families } = meetEvents({ ...joining, account: there })
  return new Map(
    [...before.dump].flatMap(([key, item]) => {
      const found =
        item.kind === "personalEvent"
          ? (there.get(key) ?? met.get(key))
          : findIn(there, getKeyNow(item, families), item, addressOf)
      return found ? [[key, found] as const] : []
    }),
  )
}

/** What the account lacks of this device: whole items, and fields never set. */
function listLacking(joining: Joining): string[] {
  const { before, account, deleted, knows } = joining
  const met = meet(joining, account)
  return [...before.dump].flatMap(([key, item]) => {
    const event = eventOf(item)
    const theirs = met.get(key) ?? null
    // D04: the calendar of a school timetable is known by its address, so the
    // account can have it again under another id than the deleted one.
    const isThere = theirs !== null && item.kind === "calendar"
    if (!isThere && (deleted.has(key) || (event && deleted.has(event))))
      return []
    if (!theirs)
      return saysSomething(item) || holdsUnknown(item, knows) ? [key] : []
    return Object.entries(item.fields)
      .filter(([name]) => !(name in theirs.fields))
      .filter((field) =>
        knows(item.kind, field[0]) ? isTyped(field) : field[1] !== null,
      )
      .map(([name]) => `${key}.${name}`)
  })
}

/** The contents of a sheet, with each name as it is stored. */
type Told = Omit<Contents, "calendars"> & {
  readonly calendars: readonly Json[]
}
/**
 * Every rule of a script gives each day between two, so its days say it all. "A series
 * shows the names from its own day until the one before the next series of the family
 * starts" (design of the repeating events), and its shift moves them to other days.
 */
const isInSeries = (item: LocalRecord, all: readonly LocalRecord[]) => {
  const date = partOf(item)
  if (!date || item.fields.repeat) return false
  const family = all.flatMap((one) => {
    const [rule, place] = [ruleOf(one), placeOf(one)]
    return rule && place?.event === date.event
      ? [{ rule, from: place.day }]
      : []
  })
  // Two parts of the same day may both give it: it is then a date of neither.
  const parts = family.filter(({ rule, from }) => {
    const isOfNext = family.some(
      (next) => next.from > from && next.from <= date.day,
    )
    if (date.day < from || isOfNext) return false
    const day = moveDay(date, rule.shift)
    return rule.from <= day && day <= (rule.until ?? day)
  })
  return parts.length === 1
}
/**
 * What the sheet says of these items. An emptied one is not counted, nor a date of a
 * series of `all`, which goes with its event, but when there is nothing else to say.
 */
function describeContents(items: readonly LocalRecord[], all = items): Told {
  const some = items.filter(saysSomething)
  const whole = some.filter((one) => !isInSeries(one, all))
  const told = whole.length > 0 ? whole : some
  const count = (kind: string) => told.filter((one) => one.kind === kind).length
  return {
    calendars: told
      .filter(({ kind }) => kind === "calendar")
      .map(({ fields }) => fields.name ?? ""),
    personalEvents: count("personalEvent"),
    tasks: count("task"),
    subjects: count("subject"),
    classMarks: count("classMark"),
  }
}
const toText = ({ calendars, ...counts }: Told) =>
  encode([
    calendars.map((name) => encode(name)).toSorted(),
    counts.personalEvents,
    counts.tasks,
    counts.subjects,
    counts.classMarks,
  ])
/** The name of a calendar may be the one of the account. */
const toCounts = (told: Told) =>
  toText({ ...told, calendars: told.calendars.map(() => "") })

/** D04: a value that differs has no copy to go to when an older one is there. */
function checkNotKept({ notKept }: JoiningSheet, joining: Joining): void {
  const { before, account, earlierCopy, isCopyOver, knows } = joining
  if (!earlierCopy && notKept.length > 0)
    fail("the sheet speaks of values that a copy will hold")
  const getFieldsNow = getNamesNow(joining, account)
  const items = [...before.dump.values()].map((item) => ({
    ...item,
    fields: getFieldsNow(item),
  }))
  const untrue = notKept.find(
    ({ kind, field, onDevice, inAccount }) =>
      encode(onDevice) === encode(inAccount) ||
      !items.some(
        (item) =>
          item.kind === kind && encode(item.fields[field]) === encode(onDevice),
      ),
  )
  if (untrue)
    fail(`the sheet has another ${untrue.kind} ${untrue.field} than here`)
  if (!earlierCopy || isCopyOver) return
  const met = meet(joining, account)
  for (const [key, item] of before.dump)
    for (const [name, value] of Object.entries(getFieldsNow(item)).filter(
      isWritten,
    )) {
      const theirs = met.get(key)
      const inAccount = theirs?.fields[name]
      if (!theirs || inAccount === undefined) continue
      if (isPlace(key, theirs, name, value)) continue
      if (encode(inAccount) === encode(value)) continue
      if (!knows(item.kind, name)) continue
      if (!notKept.some(says(theirs, name, value, inAccount)))
        fail(`the sheet does not say that ${key}.${name} is kept nowhere`)
    }
}

/** D04: one sheet when something typed would be added, or to start an account. */
export function checkQuestion(
  sheet: JoiningSheet | null,
  joining: Joining,
  { isOpen, isOther }: { isOpen: boolean; isOther: boolean },
): void {
  const lacking = listLacking(joining)
  if (!sheet) {
    // A value that no copy holds is checked once it is erased: `checkAdded`.
    if (!isOpen) fail("an account would start without a question")
    if (lacking.length > 0)
      fail(`no question, and the account lacks ${lacking.join(", ")}`)
    return
  }
  const { earlierCopy, before, account } = joining
  if (isOpen && lacking.length === 0 && sheet.notKept.length === 0)
    fail("a question, and the account lacks nothing")
  checkNotKept(sheet, joining)
  const present = account.size > 0 ? "full" : "empty"
  if (sheet.account !== (isOpen ? present : "notStarted"))
    fail(`the sheet says that the account is ${sheet.account}`)
  if (sheet.isFromOtherAccount !== isOther)
    fail(`the sheet says isFromOtherAccount: ${sheet.isFromOtherAccount}`)
  const replaced = before.dump.size > 0 ? earlierCopy : null
  if (sheet.replaces?.savedAt !== replaced?.savedAt && !joining.isCopyOver)
    fail(
      `the sheet says that it replaces the copy of ${sheet.replaces?.savedAt}, not ${replaced?.savedAt}`,
    )
  const check = (side: string, said: string, is: string) => {
    if (said !== is) fail(`the sheet says ${said} ${side}, not ${is}`)
  }
  const here = describeContents([...before.dump.values()])
  check("here", toText(sheet.onDevice), toText(here))
  const there = describeContents([...account.values()])
  check("in the account", toText(sheet.inAccount), toText(there))
  // D05: a calendar that the server no longer has stays on this device.
  const lacked = new Set(lacking.map((name) => name.replace(/\.\w+$/u, "")))
  // As the items are once they are added: what the account has stays there (D04).
  const joined = new Map([...account, ...before.dump])
  for (const [key, item] of before.dump) {
    const fields = { ...item.fields, ...account.get(key)?.fields }
    joined.set(key, { ...item, fields })
  }
  const all = [...joined].filter(([key]) => !joining.deleted.has(key))
  const added = [...joined].filter(
    ([key, item]) =>
      // One that the server lost stays on the device, unless the account has it too: then
      // the joining gives it what it lacks.
      lacked.has(key) && (item.calendar !== null || account.has(key)),
  )
  const itemsOf = (entries: typeof all) => entries.map(([, item]) => item)
  check(
    "to add",
    toCounts(sheet.added),
    toCounts(describeContents(itemsOf(added), itemsOf(all))),
  )
}

/** Cancelled, failed or killed before the end: both sides are as they were. */
export function checkUntouched(before: Holding, after: Holding): void {
  const rest = ({ queue, offers }: Holding) => toJson([queue, offers])
  if (!isSameDump(before.dump, after.dump) || rest(before) !== rest(after))
    fail("it did not end, and the device changed")
}

/** Nobody agreed to have the data of this account here. A killed app keeps it. */
export function checkNoPages(downloaded: readonly unknown[]): void {
  if (downloaded.length > 0)
    fail("it did not end, and pages of the account stay on the device")
}

/**
 * Before it asks, a device drops the rows that have nothing left to send: the item, or
 * all the values that the row names, are not on it any more (`request.ts`), as after its
 * tables were emptied. It drops nothing else, and may refuse a change.
 */
export function checkAsks(before: Holding, asked: Holding): void {
  const isHere = ({ kind, record, fields }: QueueRow) => {
    const item = before.dump.get(`${kind}/${record}`)
    if (!item || fields.length === 0) return !!item
    return fields.some((field) => item.fields[field] !== undefined)
  }
  const plain = (queue: readonly QueueRow[]) =>
    queue.map((row) => ({ ...row, refused: [] }))
  const queue = plain(asked.queue)
  const left = new Set(queue.map(toJson))
  const kept = plain(before.queue).filter(
    (row) => row.action === "delete" || isHere(row) || left.has(toJson(row)),
  )
  checkKept({ ...before, queue: kept }, { ...asked, queue })
}

/**
 * The server knows nothing of the account that it asked for: it keeps its data, its
 * edits and what it offers (`design.md`; case 111 of `edge-cases.md`).
 */
export function checkKept(before: Holding, after: Holding): void {
  const rest = ({ queue, offers }: Holding) => toJson([queue, offers])
  if (!isSameDump(before.dump, after.dump) || rest(before) !== rest(after))
    fail("the server does not know its account, and the device changed")
}

/** The account was deleted: the device keeps what it shows, and what it offers. */
export function checkEnded(before: Holding, after: Holding): void {
  const offersOf = ({ offers }: Holding) => JSON.stringify(offers)
  if (!isSameDump(before.dump, after.dump))
    fail("the account ended, and the data of the device changed")
  if (offersOf(before) !== offersOf(after))
    fail("the account ended, and the offers of the device changed")
  if (after.queue.length > 0)
    fail("the account ended, and something still waits to be sent")
}

/**
 * What an offer says after this join, whatever the student answered: the event of a task
 * and the family of a date are those of the account, when they met one there. Without it
 * the task would come back alone, and the date beside itself.
 */
function getNamesNow(
  joining: Joining,
  there = joining.after.dump,
): (item: OfferedItem) => Fields {
  const { before } = joining
  const { families } = meetEvents({ ...joining, account: there })
  const met = [...meet(joining, there)].flatMap(([key, now]) => {
    const was = before.dump.get(key)
    return was?.kind === "personalEvent" && was.record !== now.record
      ? [{ was, now }]
      : []
  })
  return (item) => {
    const { kind, fields } = item
    const { personalEvent: owner } = (fields.owner ?? {}) as Fields
    if (kind !== "task" || typeof owner !== "string")
      return nameNow(item, families)
    // The event may be back on the screen, under another id.
    const id = before.dump.has(`personalEvent/${owner}`)
      ? owner
      : getRestoredId({ kind: "personalEvent", record: owner })
    const now = met.find(({ was }) => was.record === id)?.now
    return now ? { ...fields, owner: { personalEvent: now.record } } : fields
  }
}

/**
 * An earlier text has its line under an id made from it. With another `shift` it is
 * another text.
 */
function getLineNow(
  { before, account }: Joining,
  { kind, record, fields }: OfferedItem,
  now: Fields,
): string {
  const items = [...before.offers, ...before.dump.values(), ...account.values()]
  const newer = items.find(
    (one) =>
      one.kind === kind &&
      getEarlierId({ kind, record: one.record, fields }) === record,
  )
  return newer
    ? getEarlierId({ kind, record: newer.record, fields: now })
    : record
}

/**
 * The offers stay for the same person, and end with the join of anybody else (D02).
 * Returns how many were there.
 */
export function checkOffers(
  joining: Joining,
  {
    areKept,
    isAdded,
    whyGone,
  }: {
    areKept: boolean
    /** `checkAdded` looks at this join too. */
    isAdded: boolean
    whyGone: (key: string) => GoneBy | undefined
  },
): number {
  const { before, after, account } = joining
  const getFieldsNow = getNamesNow(joining)
  // A task follows its event, when that one is gone and is back on the screen.
  const getMovedFields = (item: OfferedItem): Fields => {
    const { personalEvent } = (item.fields.owner ?? {}) as Fields
    if (item.kind !== "task" || typeof personalEvent !== "string")
      return item.fields
    const event = { kind: "personalEvent", record: personalEvent }
    const back = getRestoredId(event)
    const isBack =
      !after.dump.has(`personalEvent/${personalEvent}`) &&
      after.dump.has(`personalEvent/${back}`)
    return isBack
      ? { ...item.fields, owner: { personalEvent: back } }
      : item.fields
  }
  // A task that was brought back is in the event that came back with it.
  const getOwnText = (item: OfferedItem) => {
    const { owner: _, ...own } = getFieldsNow(item)
    return encode(own)
  }
  const list = (offers: readonly OfferedText[]) =>
    offers.flatMap((offer) =>
      [offer, ...offer.tasks].map(({ kind, record, fields }) => {
        const fieldsNow = getFieldsNow({ kind, record, fields })
        return {
          key: `${kind}/${record}`,
          // A text that the account left out has a line of its own.
          moved: `${kind}/${getEarlierId({ kind, record, fields })}`,
          // And the next id, when a line of the same text waits under that one.
          movedOn: `${kind}/${getFreeId({ kind, record, fields }, before.offers)}`,
          lineNow: `${kind}/${getLineNow(joining, { kind, record, fields }, fieldsNow)}`,
          // Another device may have brought it back.
          restored: `${kind}/${getRestoredId({ kind, record })}`,
          text: encode(fields),
          textNow: encode(fieldsNow),
          movedText: encode(
            getMovedFields({ kind, record, fields: fieldsNow }),
          ),
          ownText: getOwnText({ kind, record, fields }),
          closed: offer.closed,
          // Brought back: the student sees it in no list.
          isHidden: offer.restored,
        }
      }),
    )
  // A task may be in a line that is closed, and in the offer of its event too.
  const now = list(after.offers)
  // A `restored` line is in no list: its text is on the screen, under one of two
  // ids. Only what is named in `GoneBy` may take it from there. An engine that
  // loses the item by itself must still have the line.
  const getKeysBack = ({ kind, record, fields }: OfferedItem) =>
    [record, getEarlierId({ kind, record, fields })].map(
      (id) => `${kind}/${getRestoredId({ kind, record: id })}`,
    )
  const getShown = (item: OfferedItem) =>
    getKeysBack(item).flatMap((key) => before.dump.get(key) ?? [])
  const wasShown = (item: OfferedItem) => getShown(item).length > 0
  const isGone = (item: OfferedItem) =>
    !wasShown(item) &&
    getKeysBack(item).some((key) => whyGone(key) !== undefined)
  // The account has the same event, and the join put the two together (D04). All
  // that the student typed is in that one, or was on the screen until this join:
  // then the item is like any other, and the rules of the join ask for the last
  // screen, the sheet and the copy. A value on neither side was lost before.
  const isMerged = (item: OfferedItem) => {
    if (item.kind !== "personalEvent") return false
    const shown = getShown(item)
    // The one of this line, not of the event that it gave back.
    const others = new Map(
      [...before.dump].filter(([, one]) => !shown.includes(one)),
    )
    return [...after.dump].some(
      ([key, one]) =>
        account.has(key) &&
        one.kind === item.kind &&
        isSameEvent([item, others], [one, after.dump]) &&
        shown.some((here) => {
          const isMet = canMeet([here, before.dump], [one, after.dump])
          const sides = isAdded && isMet ? [one, here] : [one]
          return Object.entries(item.fields)
            .filter(isTyped)
            .every(([name, value]) =>
              sides.some(
                ({ fields }) => encode(fields[name]) === encode(value),
              ),
            )
        }),
    )
  }
  // No reason lets a line go on to another student.
  const settled = new Set(
    before.offers
      .filter(({ restored }) => areKept && restored)
      .flatMap((offer) => [offer, ...offer.tasks])
      .filter((item) => isGone(item) || isMerged(item))
      .map(({ kind, record }) => `${kind}/${record}`),
  )
  // A live item has an offer of its own when the account deleted it.
  const listed = list(before.offers)
  const earlier = listed.filter(
    ({ key }) => !before.dump.has(key) && !settled.has(key),
  )
  for (const was of earlier) {
    const { key, moved, movedOn, lineNow, restored } = was
    const found = now.filter(({ key: one }) =>
      [key, moved, movedOn, lineNow].includes(one),
    )
    if (!areKept) {
      if (found.length > 0) fail(`${key} is still offered to somebody else`)
      continue
    }
    // Under its new id only: a line that also stays under the old one is there twice.
    const [old, renamed] = [key, lineNow].map((id) =>
      found.find((one) => one.key === id),
    )
    // The old one may still have the names of this device.
    const isTwice =
      old !== renamed &&
      old !== undefined &&
      [old.text, old.textNow].includes(renamed?.text ?? "")
    if (isTwice) fail(`${key} is offered twice`)
    if (account.has(key) || account.has(restored)) continue
    // The student must see a line that moved, as open or closed as it was. One that
    // was hidden is news.
    const isSameLine = (one: (typeof now)[number]) =>
      one.key === key
        ? one.text === was.textNow && (was.isHidden || !one.isHidden)
        : one.text === was.movedText &&
          !one.isHidden &&
          (was.isHidden || one.closed === was.closed)
    // The limit of `design.md`: a line that the student closed, or that came back in
    // part, keeps the text without a notice, once the account took it from the screen.
    const shown = before.dump.get(restored)
    const wasClosed =
      isAdded &&
      shown !== undefined &&
      joining.deleted.has(restored) &&
      !after.dump.has(restored) &&
      listed.some(
        (one) =>
          one.key === restored &&
          one.ownText === getOwnText(shown) &&
          one.closed &&
          !one.isHidden,
      )
    // Its text was on the screen under this id. The account deleted that item, so
    // the student sees in the line of it what they saw last (D02).
    const isLineOfShown = (one: (typeof now)[number]) =>
      was.isHidden &&
      shown !== undefined &&
      one.key === restored &&
      one.ownText === getOwnText(shown) &&
      (!one.closed || wasClosed) &&
      !one.isHidden
    if (!found.some(isSameLine) && !now.some(isLineOfShown))
      fail(`${key} is no longer offered`)
  }
  // Another device brought all of it back: the line closes by itself (D02).
  const isBack = (offer: OfferedText) =>
    [offer, ...offer.tasks].every(({ kind, record }) =>
      account.has(`${kind}/${getRestoredId({ kind, record })}`),
    )
  for (const was of before.offers) {
    const line = after.offers.find(
      ({ kind, record }) => kind === was.kind && record === was.record,
    )
    if (!areKept || !line || line.closed === was.closed) continue
    // The student did not close it: a deletion of this join may open it (`design.md`).
    if (was.restored) continue
    if (!line.closed || !isBack(was))
      fail(
        `the line of ${was.kind}/${was.record} is no longer as the student left it`,
      )
  }
  return earlier.length
}

function checkSetAside({ before, setAside }: Joining): void {
  if (!setAside || !isSameDump(setAside.dump, before.dump))
    fail("the data of the device is not set aside")
}

/** D04: there is one copy, and only [Ne pas ajouter] replaces it. */
export function checkCopyKept(joining: Joining): void {
  const { setAside, earlierCopy, isCopyOver } = joining
  if (isCopyOver) return
  const isSame =
    earlierCopy && setAside
      ? setAside.savedAt === earlierCopy.savedAt &&
        isSameDump(setAside.dump, earlierCopy.dump)
      : setAside === earlierCopy
  if (!isSame) fail("the copy that was already set aside is not the same")
}

type Difference = JoinResult["differences"][number]
/** The last screen names this field, with both values. */
const says =
  (item: LocalRecord, name: string, onDevice: Json, inAccount: Json) =>
  (one: Difference): boolean =>
    one.kind === item.kind &&
    one.record === item.record &&
    one.field === name &&
    encode(one.onDevice) === encode(onDevice) &&
    encode(one.inAccount) === encode(inAccount)

/** No copy has what this device typed, so all of it is in the account. */
function checkNothingLost(joining: Joining) {
  const { before, account, knows } = joining
  const met = meet(joining, account)
  const getFieldsNow = getNamesNow(joining, account)
  for (const [key, item] of before.dump)
    for (const [name, value] of Object.entries(getFieldsNow(item)).filter(
      isTyped,
    )) {
      if (!knows(item.kind, name)) continue
      const theirs = met.get(key)
      if (theirs && isPlace(key, theirs, name, value)) continue
      if (encode(theirs?.fields[name]) !== encode(value))
        fail(`${key}.${name} is not added, and no copy has it`)
    }
}

/** [Ne pas ajouter]: the data of the account, and nothing to send. */
export function checkNotAdded(
  joining: Joining,
  result: JoinResult | null,
  /** False: there is an older copy, and no sheet said that it is replaced. */
  isCopySaid = true,
): void {
  const { before, after, account } = joining
  if (!isSameDump(after.dump, account))
    fail("not added, and the device does not show the account")
  if (after.queue.length > 0) fail("not added, and something will be sent")
  if (result && result.differences.length > 0)
    fail("not added, and the last screen speaks of two values")
  if (!isCopySaid) {
    checkCopyKept(joining)
    return checkNothingLost(joining)
  }
  if (before.dump.size > 0) checkSetAside(joining)
  else checkCopyKept(joining)
}

/** The account kept every value it had, and the device lost none of its own. */
export function checkAdded(
  joining: Joining,
  result: JoinResult | null,
  /** The one that was answered. Null when there was no question. */
  sheet: JoiningSheet | null,
  /** This account already has the task on an event that nobody knows (edge case 124). */
  isMovedAlone: (task: string, event: string) => boolean = () => false,
): void {
  const { before, after, account, deleted, setAside, knows } = joining
  const checkReplaced = (
    key: string,
    name: string,
    test: (difference: Difference) => boolean,
    message: string,
  ) => {
    // It says nothing of what it does not know (D02, 5).
    if (!knows(key.slice(0, key.indexOf("/")), name)) return
    // Killed at the end: the student saw no last screen.
    if (result && !result.differences.some(test)) fail(message)
    // Also when killed: it is in a copy, or the student saw it before.
    const copied = setAside?.dump.get(key)
    const isCopied =
      copied !== undefined &&
      encode(copied.fields[name]) === encode(before.dump.get(key)?.fields[name])
    if (!isCopied && !sheet?.notKept.some(test))
      fail(`${key}.${name} is in no copy, and no sheet showed it`)
  }
  for (const [key, { fields }] of account)
    for (const [name, value] of Object.entries(fields))
      if (encode(after.dump.get(key)?.fields[name]) !== encode(value))
        fail(`${key}.${name} is not the value of the account`)

  const offered = encode(after.offers)
  const waiting = new Set(
    after.queue.flatMap(({ kind, record, fields }) =>
      fields.map((name) => `${kind}/${record}.${name}`),
    ),
  )
  const met = meet(joining, after.dump)
  const getFieldsNow = getNamesNow(joining)
  /** A value of this device is neither shown nor offered any more. */
  let isReplaced = false
  for (const [key, item] of before.dump) {
    const written = Object.entries(getFieldsNow(item)).filter(isWritten)
    const event = eventOf(item)
    const isDeleted = deleted.has(key) || (event && deleted.has(event))
    const present = met.get(key)
    if (isDeleted && !present) {
      // Another device brought it back, under the id that each device gives it.
      const back = after.dump.get(`${item.kind}/${getRestoredId(item)}`)
      for (const [name, value] of written.filter(isTyped)) {
        const isText = typeof value === "string" && item.kind !== "calendar"
        // The rule of a series is offered back with its texts.
        if (!(isText || name === "repeat") || offered.includes(encode(value)))
          continue
        if (encode(back?.fields[name]) === encode(value)) continue
        isReplaced = true
        // Two texts for one deleted item: the one of the account is offered.
        checkReplaced(
          key,
          name,
          (one) =>
            `${one.kind}/${one.record}` === key &&
            one.field === name &&
            encode(one.onDevice) === encode(value) &&
            offered.includes(encode(one.inAccount)),
          `${key} was deleted, and its ${name} is neither offered nor said`,
        )
      }
      continue
    }
    if (!present) {
      // Its series is nowhere, so it hides nothing.
      const isLost = ![before.dump, account].some((dump) =>
        hasFamily(dump, item.fields),
      )
      if (item.kind === "dateMark" && isLost) continue
      fail(`${key} is gone from the device`)
      continue
    }
    const keyNow = `${present.kind}/${present.record}`
    const theirs = account.get(keyNow)
    for (const [name, value] of written) {
      const inAccount = theirs?.fields[name]
      if (isPlace(key, present, name, value)) {
        if (encode(present.fields[name]) !== encode(inAccount))
          fail(`${key} is in another place than ${keyNow} of the account`)
        continue
      }
      if (inAccount === undefined) {
        if (encode(present.fields[name]) !== encode(value))
          fail(`${key}.${name} is gone from the device`)
        if (!waiting.has(`${keyNow}.${name}`))
          fail(`${key}.${name} will never be sent`)
        continue
      }
      if (encode(inAccount) === encode(value)) continue
      isReplaced = true
      checkReplaced(
        key,
        name,
        says(present, name, value, inAccount),
        `${key}.${name} had another value, and nobody says it`,
      )
    }
    const owner = eventOf(present)
    // An event that another device could not send was never here.
    const isHere = event !== null && before.dump.has(event)
    const isAlone = owner !== null && isMovedAlone(keyNow, owner)
    if (owner && isHere && !after.dump.has(owner) && !(theirs && isAlone))
      fail(`${keyNow} lost its event`)
    if (item.kind !== "task" || theirs) continue
    // The same event, or the equal one that the account had.
    const now = isHere ? met.get(event) : undefined
    const isSameOwner = isHere
      ? now && owner === `${now.kind}/${now.record}`
      : encode(present.fields.owner) === encode(item.fields.owner)
    if (!isSameOwner) fail(`${keyNow} went to another owner`)
  }
  // What waited for the account of before is never sent to this one.
  const waited = new Set(before.queue.map(({ id }) => id))
  const foreign = after.queue.find(({ id }) => waited.has(id))
  if (foreign)
    fail(`what waited for another account goes to this one: ${foreign.id}`)
  checkOrder(joining)
  // D04: the copy is there when the account holds data, and when it replaced
  // something of this device.
  const isDue = account.size > 0 || isReplaced
  if (joining.earlierCopy || before.dump.size === 0) checkCopyKept(joining)
  else if (isDue) checkSetAside(joining)
  else if (result?.differences.length === 0) checkCopyKept(joining)
}

/** Tasks only this device had go after those of the account, in their order. */
function checkOrder({ before, after, account }: Joining): void {
  const inOrder = (dump: Dump) =>
    [...dump]
      .filter(([, { kind }]) => kind === "task")
      .map(([key, { fields }]) => ({
        key,
        position: fields.position as string,
      }))
      .toSorted((a, b) =>
        a.position === b.position
          ? a.key < b.key
            ? -1
            : 1
          : a.position < b.position
            ? -1
            : 1,
      )
  const tasks = inOrder(after.dump)
  const isOwn = ({ key }: { key: string }) => !account.has(key)
  const first = tasks.findIndex(isOwn)
  if (first === -1) return
  if (!tasks.slice(first).every(isOwn))
    fail("a task of the device is before one of the account")
  const present = new Set(tasks.map(({ key }) => key))
  const was = inOrder(before.dump).filter(
    (task) => isOwn(task) && present.has(task.key),
  )
  if (was.some(({ key }, index) => tasks[first + index]?.key !== key))
    fail("the tasks of the device changed their order")
}
