import {
  DAY,
  ownerIn,
  type Read,
  READ,
  readDate,
  type ShownDate,
  TEXTS,
  timeIn,
  timeOn,
  wallAt,
  weekdayOf,
} from "./calendar"
import type { Repeat } from "../../../src/events"
import type { Fields } from "../../../src/sync/contract"
import type { Holder, Log, Story } from "./calendarJudge"
import type { PlannedEdit, Screen } from "./calendarStep"
import { toText } from "./toText"

// The end of a script, for `calendarJudge.ts`: each date has what was typed on it last.
// Two edits that did not know each other may leave something else, and only what
// `design.md` of the repeating events calls a risk is accepted, by its name.

export const ACCEPTED = {
  jamaisTwice:
    "design: one device chose Jamais on the first date, and another made that date an event of its own",
  jamaisKept:
    "design: one device chose Jamais on the first date, and another deleted that date: it stays, once",
  sameDayParts: "design: two parts of one series start on the same day",
  coveredPart: "design: a part shows nothing, because another one covers it",
  twoCuts:
    "design: two devices cut one series: a part stays until its own end, or keeps what it was copied from",
  dateMadeMeanwhile:
    "design: a device changed all the dates, and another had just made one of them an event of its own, which keeps what it had",
  copyLost:
    "design: the same, and the text was only on that date: the event of the other device came first",
  dateKept:
    "design: a device deleted dates, and another had made one of them an event of its own: it stays",
  dateDeleted:
    "design: a device deleted dates, and another had changed one that was already an event of its own: it is offered back",
  undoneStart:
    "design: a changed date no longer repeats, by an undo, and another device changed its rule: the first series stops the day before",
  seriesDeleted:
    "D02 of the sync: a device deleted the series, and another had changed it: it is offered back",
  hiddenMeanwhile:
    "design: a device changed a series, and another one, which had not seen it, removed each date that would show it, or changed it alone",
  taskHidden:
    "design: one device chose Jamais on a date and typed a task there, another deleted that date, and a third one ended the series later",
  hiddenDateBack:
    "design: one device chose Jamais on the first date, and another made a part of the series: a date of it that was deleted shows again",
  startHidden:
    "design: a device made an event repeat, then deleted or moved its first date, and another one had written on that event: it shows on the next dates",
  serverRestored:
    "D02 of the sync, 3: the server came back from a backup, and the first device to sync decides",
  accountFull:
    "design: a full account refused a new item, and only the device where it was made has it",
  // Dates to correct by hand, where all that was typed is still there. `design.md` does not
  // name them yet.
  restoredMeanwhile:
    "new risk: the server came back from a backup, and a device that did not know it changed all the dates: a changed date that another device gave back first keeps what it had",
  partMadeMeanwhile:
    "new risk: a device cut the series, and another changed it: the new part keeps what it was copied from",
  partOfDeletedSeries:
    "new risk: a device deleted the series, and not the part that another had just made of it",
  ruleReplaced:
    "new risk: two devices changed the rule or the day of one series: the last one stays, for all the dates",
  dayOfRule:
    "new risk: a device moved an event while another made it repeat: only the hour moves",
  jamaisMoved:
    "new risk: a device chose Jamais on the first date while another gave the series other weekdays: the event goes to that day",
  endedMeanwhile:
    "new risk: a device ended the series earlier while an undo of another gave it these dates again",
  undoneMeanwhile:
    "new risk: two devices deleted one date, or its series, and one took it back, or brought it back from the offer: the date shows, twice when both did",
  detachedPart:
    "new risk: a part left another one of the same day, while a second device cut it or made one of its dates an event of its own: these dates show twice",
  twoEvents:
    "new risk: two devices took one date out of the series under two ids: it shows twice",
} as const
export type Accepted = keyof typeof ACCEPTED
export type Met = Map<Accepted, number>

type Dates = ReadonlyMap<string, readonly ShownDate[]>
type Entry = Log & { readonly was: Dates; readonly is: Dates }
type KeyOf = (date: ShownDate) => string

/** What a line says of a deleted event. A colour and an exam mark are not in it. */
const OFFERED = ["title", "time", "location", "description"] as const
const NONE: readonly ShownDate[] = []
const idOf = (event: string) => `personalEvent/${event}`
const has = ({ records }: Screen, event: string) => records.has(idOf(event))
const isConcurrent = (one: Entry, other: Entry) =>
  one.id !== other.id && !one.seen.has(other.id) && !other.seen.has(one.id)

const isUnseenBy = (others: readonly Entry[], one: Entry) =>
  others.some((other) => isConcurrent(one, other)) &&
  !others.some(({ seen }) => seen.has(one.id))

/** The last ones: no other of these had them. */
const lastOf = <T extends Entry>(logs: readonly T[]) =>
  logs.filter(({ id }) => !logs.some((other) => other.seen.has(id)))

const isDeletion = ({ did }: Entry) =>
  did.do === "edit" && did.edit.do === "delete"
/** The series ends the day before, whatever comes after. */
const isCut = ({ did }: Entry) =>
  did.do === "edit" && did.answer === "following"
const isAllDeleted = (edit: Entry) =>
  isDeletion(edit) && edit.did.do === "edit" && edit.did.answer === "all"
const endsRule = ({ did }: Entry) =>
  did.do === "edit" && did.edit.do === "change" && did.edit.repeat === null

/** It repeated, and it is one date now. */
function isEnded(before: Screen, after: Screen, event: string): boolean {
  const isSeries = (one: Screen) => Boolean(fieldsIn(one, event)?.repeat)
  return isSeries(before) && !isSeries(after)
}

/**
 * An event starts to repeat, and its tasks are on the first date: the day of the form, or
 * the next one that was picked.
 */
function isOnStart(
  { did, before, after }: Entry,
  event: string,
  isTask: (id: string) => boolean,
): boolean {
  if (did.do !== "edit" || did.edit.do !== "change") return true
  if (!isEnded(after, before, event)) return true
  const { edit } = did
  const numberIn = (at: number) => Math.floor(wallAt(at) / DAY)
  const day = numberIn(edit.form.saved.startsAt.getTime())
  const weekdays: readonly number[] = edit.repeat?.weekdays ?? [weekdayOf(day)]
  const start = [0, 1, 2, 3, 4, 5, 6]
    .map((days) => day + days)
    .find((one) => weekdays.includes(weekdayOf(one)))
  const date = after.calendar.dates.find(({ tasks }) => tasks.some(isTask))
  return date !== undefined && numberIn(date.startsAt) === start
}

/** Nothing but a day, an hour or a rule. */
const hasNoText = ({ did }: Entry): boolean =>
  did.do === "edit" &&
  did.task === null &&
  did.edit.do === "change" &&
  toText({ ...did.edit.form.opened, startsAt: null, endsAt: null }) ===
    toText({ ...did.edit.form.saved, startsAt: null, endsAt: null })

/** It was typed on the series, and this event of one date follows it. */
const isCopyOn = ({ did, open }: Entry, event: string): boolean =>
  did.do === "edit" && did.answer !== "this" && open?.event !== event

/** It typed a task, or a text of this event. */
function hasTextOn({ did, after }: Entry, event: string): boolean {
  if (did.do !== "edit") return false
  if (did.edit.do !== "change") return did.task !== null
  const { opened, saved } = did.edit.form
  return (["title", "location", "description"] as const).some(
    (name) =>
      saved[name] !== opened[name] &&
      fieldsIn(after, event)?.[name] === saved[name],
  )
}

/** A part that one device made, and what another one did without having seen it. */
const nameOfCut = (edit: Entry, maker: Entry): Accepted =>
  isAllDeleted(edit)
    ? "partOfDeletedSeries"
    : isCut(edit) && isCut(maker)
      ? "twoCuts"
      : "partMadeMeanwhile"

const fieldsIn = ({ records }: Screen, event: string) =>
  records.get(idOf(event))?.fields

const isChanged = ({ before, after }: Entry, event: string) =>
  toText(fieldsIn(before, event) ?? null) !==
  toText(fieldsIn(after, event) ?? null)

/** The day and the hours of `textOfTime`, on the clock of Paris. */
function wallOf(time: string): readonly [day: string, hours: string] {
  const walls = time
    .split(" ")
    .map((at) => new Date(wallAt(Date.parse(`${at}Z`))).toISOString())
  return [
    walls[0]?.slice(0, 10) ?? "",
    walls.map((wall) => wall.slice(11, 16)).join(),
  ]
}

/** The day of a series is in its rule, and its hour is not: each has its last one. */
function isMergeOf(time: string, typed: readonly string[]): boolean {
  const [day, hours] = wallOf(time)
  const walls = typed.map(wallOf)
  return (
    walls.some(([one]) => one === day) && walls.some(([, one]) => one === hours)
  )
}

const hasTask = ({ records }: Screen, text: unknown) =>
  [...records.values()].some(
    ({ kind, fields }) => kind === "task" && fields.text === text,
  )
const ownerOf = ({ records }: Screen, text: unknown) =>
  [...records.values()]
    .filter(({ kind, fields }) => kind === "task" && fields.text === text)
    .map(({ fields }) => ownerIn(fields))
    .join()
const tasksOn = ({ records }: Screen, event: string) =>
  [...records.values()].flatMap(({ kind, fields }) =>
    kind === "task" && ownerIn(fields) === event ? [fields.text] : [],
  )

/** This part becomes a series of its own, away from another one of the same day. */
function leavesFamily({ before, after }: Entry, event: string): boolean {
  const then = fieldsIn(after, event)
  const isAlone = Boolean(then?.repeat) && !then?.partOf
  return isAlone && Boolean(fieldsIn(before, event)?.partOf)
}

/** What a line would offer of this event. */
const readTyped = (screen: Screen, event: string) =>
  toText([
    OFFERED.map((name) => fieldsIn(screen, event)?.[name] ?? null),
    tasksOn(screen, event).map(toText).toSorted(),
  ])

/** Only what the student changed in the form. */
function describe({ answer, edit, task }: PlannedEdit) {
  if (edit.do !== "change") return [answer, edit, task]
  const { opened, saved } = edit.form
  const typed = Object.entries(saved).filter(
    ([name, value]) =>
      JSON.stringify(value) !==
      JSON.stringify(opened[name as keyof typeof opened]),
  )
  return [answer, Object.fromEntries(typed), { repeat: edit.repeat }]
}

class End {
  readonly faults: string[] = []
  readonly #logs: readonly Entry[]
  readonly #now: Screen
  readonly #dates: Dates
  /** The events that held each date, on any device. */
  readonly #holders = new Map<string, Map<string, ShownDate>>()
  readonly #keyOf: KeyOf
  readonly #met: Met
  readonly #forgotten: number
  readonly #devices: readonly Holder[]
  /** The edits whose texts show nowhere, as `design.md` says: `calendarTexts.ts`. */
  readonly #accepted: ReadonlySet<number>

  constructor(
    { logs, forgotten }: Story,
    devices: readonly Holder[],
    now: Screen,
    keyOf: KeyOf,
    met: Met,
    accepted: ReadonlySet<number>,
  ) {
    this.#accepted = accepted
    this.#forgotten = forgotten
    this.#devices = devices
    const group = ({ calendar }: Screen): Dates => {
      const dates = new Map<string, ShownDate[]>()
      for (const date of calendar.dates) {
        const key = keyOf(date)
        dates.set(key, [...(dates.get(key) ?? []), date])
      }
      return dates
    }
    this.#keyOf = keyOf
    this.#met = met
    this.#now = now
    this.#dates = group(now)
    this.#logs = logs.map((log) => ({
      ...log,
      was: group(log.before),
      is: group(log.after),
    }))
    for (const { is } of this.#logs) this.#hold(is)
    this.#hold(this.#dates)
  }

  #hold(shown: Dates): void {
    for (const [key, dates] of shown) {
      const holders = this.#holders.get(key) ?? new Map<string, ShownDate>()
      this.#holders.set(key, holders)
      for (const date of dates)
        if (date.isRepeated || !holders.has(date.event))
          holders.set(date.event, date)
    }
  }

  #accept(name: Accepted): true {
    this.#met.set(name, (this.#met.get(name) ?? 0) + 1)
    return true
  }

  #isForgotten(last: readonly Entry[]): boolean {
    const isAll = last.every(({ id }) => id < this.#forgotten)
    return last.length > 0 && isAll && this.#accept("serverRestored")
  }

  check(): void {
    const keys = new Set([
      ...this.#dates.keys(),
      ...this.#logs.flatMap(({ is }) => [...is.keys()]),
    ])
    for (const key of keys) {
      const faults = [
        ...this.#checkShown(key),
        ...(this.#dates.get(key) ?? []).flatMap((date) =>
          READ.flatMap((name) => this.#checkValue(key, name, date)),
        ),
      ]
      if (faults.length === 0) continue
      if (this.faults.length === 0) this.faults.push(...this.#historyOf(key))
      this.faults.push(...faults)
    }
    this.faults.push(...this.#checkTasks())
  }

  /** Each task is on the date where it was typed. */
  #checkTasks(): string[] {
    return this.#logs.flatMap((edit) => {
      const { id, did, open } = edit
      if (did.do !== "edit" || did.task === null || !open) return []
      const isTask = (one: string) =>
        this.#now.records.get(`task/${one}`)?.fields.text === did.task
      const found = this.#now.calendar.dates.find(({ tasks }) =>
        tasks.some(isTask),
      )
      const { from, after } = this.#startOf(edit, open, isTask)
      const to = found && this.#keyOf(found)
      if (!to || to === from || this.#isTaskGone(did.task)) return []
      const last = this.#lastOn(from)
      const isAlong = after.calendar.dates
        .filter((one) => this.#keyOf(one) === from)
        .every(({ event }) => {
          // Hidden there, or an event of its own since.
          const hides = last.filter(
            ({ is }) => !is.get(from)?.some((one) => one.event === event),
          )
          return (
            hides.some(
              (one) =>
                this.#movesDates(one, event) && isOnStart(one, event, isTask),
            ) ||
            this.#isRuleReplaced(from) ||
            (this.#isStartHidden(edit, event, hides) &&
              this.#accept("startHidden"))
          )
        })
      return isAlong
        ? []
        : [`"${did.task}", typed by ${id} on ${from}, is on ${to}`]
    })
  }

  /**
   * Where the task was typed. Or the first date of the series that its event became later:
   * its days have new names, also when one of them is the day of before.
   */
  #startOf(
    typing: Entry,
    open: ShownDate,
    isTask: (id: string) => boolean,
  ): { from: string; after: Screen } {
    const dateIn = ({ calendar }: Screen) =>
      calendar.dates.find(({ tasks }) => tasks.some(isTask))
    const event = dateIn(typing.after)?.event ?? open.event
    const [start] = lastOf(
      this.#logs.filter(
        (one) =>
          one.seen.has(typing.id) &&
          isEnded(one.after, one.before, event) &&
          isOnStart(one, event, isTask),
      ),
    )
    const date = start && dateIn(start.after)
    if (!start || !date) return { from: this.#keyOf(open), after: typing.after }
    return { from: this.#keyOf(date), after: start.after }
  }

  // --- What a date shows -----------------------------------------------------

  /** What each event that ever held this date would give it on this screen. */
  #givenIn(
    screen: Screen,
    key: string,
    name: Read,
    date: ShownDate,
  ): Map<string, string> {
    const given = new Map<string, string>()
    for (const [event, holder] of this.#holders.get(key) ?? []) {
      const fields = fieldsIn(screen, event)
      if (!fields) continue
      const rule = (fields.repeat ?? holder.fields.repeat) as Repeat | null
      const time =
        holder.isRepeated &&
        holder.date &&
        rule &&
        (date.isRepeated || event !== date.event)
          ? timeOn({ fields, rule }, holder.date.day)
          : timeIn(fields)
      given.set(event, readDate({ ...time, fields })[name])
    }
    return given
  }

  /** A new event starts as a copy: is this value another one than its date had? */
  #isTypedIn({ was, is }: Entry, event: string, name: Read): boolean {
    return [...is].some(([key, dates]) =>
      dates.some(
        (date) =>
          date.event === event &&
          was.has(key) &&
          !was
            .get(key)
            ?.some((one) => readDate(one)[name] === readDate(date)[name]),
      ),
    )
  }

  /** The event that holds a date, with those that it was copied from. */
  #carriersOf(key: string, event: string): readonly string[] {
    const carriers = [event]
    for (const one of carriers)
      for (const { was, before, after } of this.#logs)
        if (!has(before, one) && has(after, one))
          for (const from of was.get(key) ?? NONE)
            if (!carriers.includes(from.event)) carriers.push(from.event)
    return carriers
  }

  #isWrittenOn(edit: Entry, event: string, name: Read): boolean {
    const [was, is] = [
      fieldsIn(edit.before, event),
      fieldsIn(edit.after, event),
    ]
    // The rule says the day.
    if (name === "time") return isChanged(edit, event)
    return toText(was?.[name] ?? null) !== toText(is?.[name] ?? null)
  }

  #checkValue(key: string, name: Read, date: ShownDate): string[] {
    const edits = this.#logs.map((log) => {
      const shownIn = (dates: Dates) =>
        new Set((dates.get(key) ?? NONE).map((one) => readDate(one)[name]))
      const shown = shownIn(log.is)
      const was = shownIn(log.was)
      // Typed on an event that did not give this date yet, a value is for it too.
      const given = this.#givenIn(log.after, key, name, date)
      const old = this.#givenIn(log.before, key, name, date)
      const isNew = [...shown].some((value) => !was.has(value))
      const isTyped = [...given].some(([event, value]) =>
        has(log.before, event)
          ? old.get(event) !== value
          : this.#isTypedIn(log, event, name),
      )
      // A date that comes back reads as before, and nobody typed that.
      const isWritten = isTyped || (isNew && was.size > 0)
      return { ...log, isNew, isWritten, shown, given }
    })
    const value = readDate(date)[name]
    const brought = lastOf(edits.filter((one) => one.isNew || one.isWritten))
    if (brought.some(({ shown }) => shown.has(value))) return []
    // Typed on an event that was deleted since: it was seen there, or it is offered.
    const isGone = (edit: Entry) =>
      edit.is
        .get(key)
        ?.every(
          ({ event }) =>
            !has(this.#now, event) &&
            edits.some(
              (one) =>
                (one.id === edit.id || edit.seen.has(one.id)) &&
                isChanged(one, event),
            ) &&
            this.#isOffered(edit, event, key),
        ) ?? false
    const written = edits.filter(({ isWritten }) => isWritten)
    // Or the student hid this date afterwards, with what was typed on it.
    const isHidden = ({ id, is }: Entry) =>
      this.#logs.some(
        (one) =>
          one.seen.has(id) &&
          is.has(key) &&
          one.was.has(key) &&
          !one.is.has(key),
      )
    const left = (written.length > 0 ? lastOf(written) : brought).filter(
      (one) => !isGone(one) && !isHidden(one),
    )
    // Typed on a series that no longer gave this date there: it is not for this one.
    const onDate = left.filter(({ shown }) => shown.size > 0)
    const last = onDate.length > 0 ? onDate : left
    const isKnown = edits.some(
      ({ shown, given }) =>
        shown.has(value) || [...given.values()].includes(value),
    )
    if (last.length === 0 && isKnown) return []
    // `#checkShown` says whether it may show twice.
    const isOnOther = (this.#dates.get(key) ?? NONE).some(
      (one) =>
        one.event !== date.event &&
        last.some(({ shown }) => shown.has(readDate(one)[name])),
    )
    if (isOnOther) return []
    const carriers = this.#carriersOf(key, date.event)
    const isGiven = last.some((edit) =>
      [...edit.given].some(
        ([event, one]) => one === value && isChanged(edit, event),
      ),
    )
    if (isGiven) {
      const isOther = ({ after }: Entry) =>
        carriers.some(
          (event) =>
            has(after, event) &&
            Boolean(fieldsIn(after, event)?.repeat) !== date.isRepeated,
        )
      if (name === "time" && last.some(isOther))
        this.#accept(date.isRepeated ? "dayOfRule" : "jamaisMoved")
      return []
    }
    if (onDate.length === 0 && isKnown) return []
    const isMerged =
      name === "time" &&
      date.isRepeated &&
      isMergeOf(
        value,
        last.flatMap(({ shown }) => [...shown]),
      )
    if (isMerged) return []
    // Its date was hidden, and comes back with the hour that the others got meanwhile.
    if (last.length === 0 && name === "time") return []
    if (last.length === 0)
      return [`${key} has ${name} ${value}, which nobody typed`]
    const isAccepted = last.every((edit) => {
      const others = edits.filter((one) => isConcurrent(one, edit))
      // Both typed on one event: the last one stays, as in any event.
      const isBeaten = others.some((one) =>
        [...one.given].some(
          ([event, given]) =>
            given === value &&
            this.#isWrittenOn(one, event, name) &&
            this.#isWrittenOn(edit, event, name),
        ),
      )
      if (isBeaten || this.#isOnEventAgain(edit, others, key, name, value))
        return true
      // Another event holds the date since, made without having seen that edit.
      const maker = others.find(
        ({ before, after, shown, given }) =>
          (shown.has(value) || [...given.values()].includes(value)) &&
          carriers.some(
            (event) =>
              has(after, event) &&
              // "Jamais" keeps the id, for the one date that stays.
              (!has(before, event) ||
                (!date.isRepeated && isEnded(before, after, event))),
          ),
      )
      if (maker)
        return this.#accept(
          date.isRepeated ? nameOfCut(edit, maker) : "dateMadeMeanwhile",
        )
      const isOldKept =
        this.#isMadeWithOld(edit, key, name, date) ||
        this.#isCopyLate(edit, name, date)
      if (isOldKept) return this.#accept("restoredMeanwhile")
      // "Jamais" kept the id, with what was typed on it.
      const isTypedOnKept = edits.some(
        (one) =>
          one.given.get(date.event) === value &&
          this.#isWrittenOn(one, date.event, name),
      )
      const isEndedThere = others.some(({ before, after }) =>
        isEnded(before, after, date.event),
      )
      if (name !== "time" && isTypedOnKept && isEndedThere)
        return this.#accept("jamaisKept")
      const isMoved = (one: Entry) =>
        carriers.some((event) => this.#movesDates(one, event))
      return (
        name === "time" &&
        isMoved(edit) &&
        others.some(isMoved) &&
        this.#accept("ruleReplaced")
      )
    })
    if (isAccepted || this.#isForgotten(last)) return []
    if (this.#isBack(date)) {
      this.#accept("serverRestored")
      return []
    }
    // The event that said it is deleted, and a part gives this date again.
    const isUncovered = last.every(({ is }) =>
      (is.get(key) ?? NONE).every((one) => !has(this.#now, one.event)),
    )
    if (isUncovered && date.isRepeated) {
      this.#accept("partOfDeletedSeries")
      return []
    }
    if (date.isRepeated && this.#isUncovered(date)) {
      this.#accept("coveredPart")
      return []
    }
    // The other device moved the start of the series after this one had cut it: it goes on.
    const isMovedOn = last.every((edit) =>
      this.#logs.some(
        (one) => isConcurrent(one, edit) && this.#movesDates(one, date.event),
      ),
    )
    if (isMovedOn && isKnown && date.isRepeated) {
      this.#accept("ruleReplaced")
      return []
    }
    // It left its family with this date, and the other device had just cut it there.
    const isDetached = this.#logs.some(
      (one) =>
        leavesFamily(one, date.event) &&
        last.every((edit) => isConcurrent(one, edit)),
    )
    if (isDetached) {
      this.#accept("detachedPart")
      return []
    }
    // The part of the same day shows this date since the other one left: both are there.
    const holders = [...(this.#holders.get(key)?.keys() ?? [])]
    const isOnTwin = last.every(({ shown }) =>
      this.#now.calendar.dates.some(
        (one) =>
          one.event !== date.event &&
          holders.includes(one.event) &&
          shown.has(readDate(one)[name]),
      ),
    )
    if (isOnTwin && this.#areTwins(new Set(holders))) {
      this.#accept("sameDayParts")
      return []
    }
    const wanted = last.map(
      ({ id, shown }) => `${[...shown].join(" and ")} (${id})`,
    )
    return [`${key} has ${name} ${value}, not ${wanted.join(" or ")}`]
  }

  /** An undo gives a date back to its event, with what another device typed there. */
  #isOnEventAgain(
    undo: Entry,
    others: readonly (Entry & { given: ReadonlyMap<string, string> })[],
    key: string,
    name: Read,
    value: string,
  ): boolean {
    const eventsOf = (dates: Dates) =>
      (dates.get(key) ?? NONE).map(({ event }) => event)
    const back = eventsOf(undo.is).filter(
      (event) => !eventsOf(undo.was).includes(event),
    )
    return (
      undo.did.do === "undo" &&
      others.some(({ given, ...one }) =>
        back.some(
          (event) =>
            given.get(event) === value && this.#isWrittenOn(one, event, name),
        ),
      )
    )
  }

  /**
   * An edit of several dates also writes in the changed ones, as a copy without a time. After
   * a restore, the first device to give a changed date back decides (D02 of the sync, 3).
   * An hour is still on another date, and `calendarTexts.ts` looks for each text.
   */
  #isCopyLate(edit: Entry, name: Read, { event }: ShownDate): boolean {
    const isCopy =
      edit.did.do === "edit" &&
      edit.did.answer !== "this" &&
      edit.open?.event !== event &&
      has(edit.before, event)
    const hoursOf = (date: ShownDate) => wallOf(readDate(date).time)[1]
    const hours = edit.after.calendar.dates
      .filter((date) => date.event === event)
      .map(hoursOf)
    const isMade = this.#logs.some(
      ({ id, before, after }) =>
        id < this.#forgotten && !has(before, event) && has(after, event),
    )
    return (
      isCopy &&
      isMade &&
      edit.id >= this.#forgotten &&
      (name !== "time" ||
        this.#now.calendar.dates.some(
          (date) => date.event !== event && hours.includes(hoursOf(date)),
        ))
    )
  }

  /**
   * A device that restores what the server lost still shows its own value, when the account
   * has this one already. A date made an event of its own then keeps what it showed.
   */
  #isMadeWithOld(
    edit: Entry,
    key: string,
    name: Read,
    date: ShownDate,
  ): boolean {
    const { event } = date
    const value = readDate(date)[name]
    return (
      this.#forgotten > 0 &&
      this.#logs.some(
        ({ seen, before, after, was }) =>
          seen.has(edit.id) &&
          !has(before, event) &&
          has(after, event) &&
          was.get(key)?.some((one) => readDate(one)[name] === value) === true,
      )
    )
  }

  // --- How many times it shows -----------------------------------------------

  /** The last edits that gave this date to another event, or took it away. */
  #lastOn(key: string): Entry[] {
    const holdersIn = (dates: Dates) =>
      (dates.get(key) ?? NONE).map(({ event }) => event).join()
    return lastOf(
      this.#logs.filter(({ was, is }) => holdersIn(was) !== holdersIn(is)),
    )
  }

  #checkShown(key: string): string[] {
    const countIn = (dates: Dates) => (dates.get(key) ?? NONE).length
    const last = this.#lastOn(key)
    const shown = this.#dates.get(key) ?? NONE
    const counts = last.map(({ is }) => countIn(is))
    const most = Math.max(0, ...counts)
    const say = (what: string) =>
      this.#isForgotten(last)
        ? []
        : [`${key} ${what} (${last.map(({ id }) => id).join()})`]
    const [shows, hides] = [
      last.filter(({ is }) => countIn(is) > 0),
      last.filter(({ is }) => countIn(is) === 0),
    ]
    if (shown.length === 0) {
      const isOwn = (date: ShownDate) => !date.isRepeated
      const own = shows.filter(({ is }) => is.get(key)?.some(isOwn))
      const lost = [
        ...this.#checkDeleted(key, hides),
        ...this.#checkHidden(key, hides),
      ]
      if (lost.length > 0 || shows.length === 0) return lost
      // A deleted date is hidden in each part, whoever made it.
      if (own.length === 0 && hides.some(isDeletion)) return []
      if (own.length === 0 && hides.length > 0) {
        const pair = shows.flatMap((one) => hides.map((two) => [one, two]))
        const areCuts = pair.every((both) => both.every(isCut))
        const isReplaced = !areCuts && this.#isRuleReplaced(key)
        if (areCuts) this.#accept("twoCuts")
        else this.#accept(isReplaced ? "ruleReplaced" : "partMadeMeanwhile")
        return []
      }
      const kept = own.filter((edit) =>
        (edit.is.get(key) ?? NONE).every(
          ({ event }) => !this.#isStartHidden(edit, event, hides),
        ),
      )
      if (own.length > 0 && kept.length === 0) return []
      return this.#isGone(key, own.length > 0 ? kept : shows)
        ? []
        : say("shows no more")
    }
    if (!shown.every((date) => this.#isKept(key, date, hides)))
      return say("shows again")
    if (shown.length > 1 && shown.length > most && !this.#isTwice(key, shown))
      return say("shows twice")
    return []
  }

  /** What was typed on the event of a date while another device deleted that event. */
  #checkDeleted(key: string, hides: readonly Entry[]): string[] {
    const isUnseen = (one: Entry) => isUnseenBy(hides, one)
    const typed = this.#logs.filter(isUnseen).flatMap((edit) =>
      (edit.is.get(key) ?? NONE).flatMap(({ event, isRepeated }) => {
        const { before, after } = edit
        const isTyped =
          has(before, event) &&
          readTyped(before, event) !== readTyped(after, event) &&
          // What an undo leaves was typed before, or never.
          edit.did.do !== "undo" &&
          !this.#isTakenBack(edit, event)
        return isTyped && !has(this.#now, event)
          ? [{ ...edit, event, isRepeated }]
          : []
      }),
    )
    return lastOf(typed).flatMap((edit) => {
      if (!this.#isOffered(edit, edit.event, key))
        return this.#isForgotten([edit]) ||
          this.#isAcceptedThenDeleted(edit, edit.event)
          ? []
          : [`${key} is deleted with what ${edit.id} typed on it`]
      this.#accept(edit.isRepeated ? "seriesDeleted" : "dateDeleted")
      return []
    })
  }

  /** What was typed on an event of one date, while another device deleted that date. */
  #checkHidden(key: string, hides: readonly Entry[]): string[] {
    // A new day or a new rule moves the event with all that is on it.
    if (!hides.some(isDeletion)) return []
    return this.#logs
      .filter((one) => isUnseenBy(hides, one))
      .flatMap((edit) =>
        (edit.is.get(key) ?? NONE)
          .filter(
            ({ event, isRepeated }) =>
              !isRepeated &&
              has(this.#now, event) &&
              !this.#isAcceptedOn(edit, event) &&
              !isCopyOn(edit, event) &&
              readTyped(edit.before, event) !== readTyped(edit.after, event) &&
              !this.#isTakenBack(edit, event),
          )
          .flatMap(({ event }) => {
            const isCovered =
              this.#now.calendar.silent.includes(event) &&
              this.#now.parts.some(({ record, end }) => record === event && end)
            if (isCovered) this.#accept("coveredPart")
            else if (this.#isStartHidden(edit, event, hides))
              this.#accept("startHidden")
            else if (hasNoText(edit) && this.#isRuleReplaced(key))
              this.#accept("ruleReplaced")
            else if (!this.#isForgotten([edit])) {
              const isShown = !this.#now.calendar.silent.includes(event)
              const where = isShown ? "" : ", which shows nowhere"
              return [
                `${key} is hidden with what ${edit.id} typed on it${where}`,
              ]
            }
            return []
          }),
      )
  }

  /** And who deleted it had these texts. Else they are offered back, as a task always is. */
  #isAcceptedThenDeleted(edit: Entry, event: string): boolean {
    const isTask = edit.did.do === "edit" && edit.did.task !== null
    return (
      !isTask &&
      this.#isAcceptedOn(edit, event) &&
      this.#logs.some(
        ({ seen, before, after }) =>
          seen.has(edit.id) && has(before, event) && !has(after, event),
      )
    )
  }

  /**
   * Its texts on this event are accepted, with the day and the hour of the same save. Or it
   * is an undo, and leaves the texts of such an edit.
   */
  #isAcceptedOn(edit: Entry, event: string): boolean {
    const { id, did, seen, after } = edit
    return (
      (this.#accepted.has(id) && hasTextOn(edit, event)) ||
      (did.do === "undo" &&
        this.#logs.some(
          (one) =>
            this.#accepted.has(one.id) &&
            seen.has(one.id) &&
            readTyped(one.after, event) === readTyped(after, event),
        ))
    )
  }

  #isTakenBack(edit: Entry, event: string): boolean {
    return this.#logs.some(
      ({ did, seen, after }) =>
        did.do === "undo" &&
        seen.has(edit.id) &&
        readTyped(after, event) === readTyped(edit.before, event),
    )
  }

  /**
   * It was one date for the device that typed there, or that save made it one ("Jamais"). It
   * was the first one of a series for the device that deleted it, alone or with the following
   * ones, or moved it alone, and neither had seen the other. Both write on one id: all of it
   * is on the dates that are left.
   */
  #isStartHidden(edit: Entry, event: string, hides: readonly Entry[]): boolean {
    const ruleIn = (screen: Screen) => fieldsIn(screen, event)?.repeat ?? null
    const removals = hides.filter(
      (one) =>
        one.did.do === "edit" &&
        (one.did.answer === "this" || (isDeletion(one) && isCut(one))),
    )
    const areStarts =
      removals.length > 0 &&
      removals.every(
        (one) =>
          isConcurrent(one, edit) &&
          ruleIn(one.before) !== null &&
          has(one.after, event),
      )
    const rule = toText(ruleIn(this.#now))
    const isRuledUnseen = this.#logs.some(
      (one) =>
        one.id !== edit.id &&
        !edit.seen.has(one.id) &&
        toText(ruleIn(one.after)) === rule &&
        toText(ruleIn(one.before)) !== rule,
    )
    // Or the backup of the server had the rule that "Jamais" took away.
    const isRuleBack = this.#logs.some(
      ({ id, before, after }) =>
        id < this.#forgotten && isEnded(before, after, event),
    )
    const others = hides.filter((one) => !removals.includes(one))
    const isShown = this.#now.calendar.dates.some(
      (one) => one.event === event || one.series.includes(event),
    )
    const tasks = tasksOn(edit.after, event).filter(
      (text) =>
        !tasksOn(edit.before, event).includes(text) &&
        !this.#isTaskGone(text) &&
        !this.#isTaskMoved(edit, text),
    )
    const isWhole =
      tasks.every((text) => tasksOn(this.#now, event).includes(text)) &&
      TEXTS.every((name) => this.#isLastOn(edit, event, name))
    return (
      (ruleIn(edit.before) === null || ruleIn(edit.after) === null) &&
      areStarts &&
      ruleIn(this.#now) !== null &&
      (isRuledUnseen || isRuleBack) &&
      !others.some(isDeletion) &&
      isShown &&
      isWhole
    )
  }

  /** A student who had it on the screen changed that date alone: it is still there. */
  #isTaskMoved({ id }: Entry, text: unknown): boolean {
    const dateIn = (screen: Screen) => {
      const isIt = (task: string) =>
        screen.records.get(`task/${task}`)?.fields.text === text
      const date = screen.calendar.dates.find(({ tasks }) => tasks.some(isIt))
      return date && this.#keyOf(date)
    }
    const moves = this.#logs.filter(
      ({ before, after }) => ownerOf(before, text) !== ownerOf(after, text),
    )
    return (
      moves.some(({ seen }) => seen.has(id)) &&
      moves.every(
        (one) =>
          one.id === id ||
          (one.seen.has(id) && dateIn(one.before) === dateIn(one.after)),
      )
    )
  }

  /** A student deleted it, moved it somewhere else, or brought it back with its event. */
  #isTaskGone(text: unknown): boolean {
    return this.#logs.some(
      ({ did, before, after }) =>
        (hasTask(before, text) && !hasTask(after, text)) ||
        (did.do === "other" && ownerOf(before, text) !== ownerOf(after, text)),
    )
  }

  /** What this edit wrote there still is, or another one wrote it since. */
  #isLastOn(edit: Entry, event: string, name: Read): boolean {
    const isWritten = (one: Entry) =>
      has(one.before, event) && this.#isWrittenOn(one, event, name)
    if (!isWritten(edit)) return true
    const value = fieldsIn(edit.after, event)?.[name] ?? null
    return (
      toText(value) === toText(fieldsIn(this.#now, event)?.[name] ?? null) ||
      this.#logs.some(
        (one) => one !== edit && !edit.seen.has(one.id) && isWritten(one),
      )
    )
  }

  /** Every edit that took the date away did it without knowing its event. */
  #isKept(key: string, date: ShownDate, last: readonly Entry[]): boolean {
    const eventsOf = (dates: Dates) =>
      (dates.get(key) ?? NONE).map(({ event }) => event)
    const carriers = this.#carriersOf(key, date.event)
    if (this.#isBack(date)) return this.#accept("serverRestored")
    if (this.#isGivenBack(key, date)) return this.#accept("hiddenDateBack")
    const part = this.#now.parts.find(({ record }) => record === date.event)
    const isTwin = this.#now.parts.some(
      (one) =>
        one !== part && one.family === part?.family && one.start === part.start,
    )
    return last.every((edit) => {
      const others = this.#logs.filter((one) => isConcurrent(one, edit))
      const makerOf = (event: string) =>
        has(edit.before, event)
          ? undefined
          : others.find(({ after }) => has(after, event))
      const made =
        others
          .flatMap(({ is }) => is.get(key) ?? NONE)
          .find(({ event }) => makerOf(event)) ??
        (carriers.some(makerOf) ? date : undefined)
      if (made && !made.isRepeated) return this.#accept("dateKept")
      const maker = made && [made.event, ...carriers].map(makerOf).find(Boolean)
      if (maker) return this.#accept(nameOfCut(edit, maker))
      if (others.some((one) => endsRule(one) && one.is.has(key)))
        return this.#accept("jamaisKept")
      if (this.#isRuleReplaced(key)) return this.#accept("ruleReplaced")
      if (part && others.some((one) => this.#isMovedPast(part, one, edit)))
        return this.#accept("partMadeMeanwhile")
      if (isTwin) return this.#accept("sameDayParts")
      if (others.some((one) => leavesFamily(one, date.event)))
        return this.#accept("detachedPart")
      if (others.some(({ did, is }) => did.do === "undo" && is.has(key)))
        return this.#accept("undoneMeanwhile")
      const isCovered =
        date.isRepeated &&
        has(edit.after, date.event) &&
        !eventsOf(edit.was).includes(date.event)
      return (
        (isCovered || this.#isUncovered(date)) && this.#accept("coveredPart")
      )
    })
  }

  /**
   * "Jamais" on the first date sets the hidden dates of its series back to visible (D03),
   * and another device had made the part that gives this one, unseen.
   */
  #isGivenBack(key: string, { event, date }: ShownDate): boolean {
    if (!date || (this.#dates.get(key) ?? NONE).length !== 1) return false
    const isHiddenIn = ({ records }: Screen) =>
      [...records.values()].some(
        ({ kind, fields }) =>
          kind === "dateMark" &&
          fields.hidden === true &&
          toText(fields.date) === toText(date),
      )
    const makers = this.#logs.filter(
      ({ before, after, was }) =>
        !has(before, event) &&
        Boolean(fieldsIn(after, event)?.repeat) &&
        isHiddenIn(before) &&
        !was.has(key),
    )
    return this.#logs.some(
      (one) =>
        endsRule(one) &&
        isHiddenIn(one.before) &&
        !isHiddenIn(one.after) &&
        !one.was.has(key) &&
        makers.some((maker) => isConcurrent(maker, one)),
    )
  }

  /** One moved the start of this part to after the one that the other made. */
  #isMovedPast(
    { record, family, start }: Screen["parts"][number],
    move: Entry,
    cut: Entry,
  ): boolean {
    const partIn = ({ parts }: Screen, event: string) =>
      parts.find((part) => part.record === event)
    const isMade = cut.after.parts.some(
      (part) =>
        part.family === family &&
        part.start < start &&
        !partIn(cut.before, part.record),
    )
    return (
      isMade &&
      partIn(move.before, record)?.start !== start &&
      partIn(move.after, record)?.start === start
    )
  }

  /** The part that covered this date was deleted, or lost its rule: the date shows (D03). */
  #isUncovered({ event, date }: ShownDate): boolean {
    return this.#logs.some(({ after: { parts } }) => {
      const part = parts.find(({ record }) => record === event)
      if (!part?.end || !date || part.end > date.day) return false
      const covers = parts.filter(
        ({ family, start }) => family === part.family && start === part.end,
      )
      return covers.every(({ record }) =>
        this.#logs.some(
          ({ before, after }) =>
            before.parts.some((one) => one.record === record) &&
            !after.parts.some((one) => one.record === record),
        ),
      )
    })
  }

  /** The account forgot that this event was deleted. */
  #isBack({ event }: ShownDate): boolean {
    return this.#logs.some(
      ({ id, before, after }) =>
        id < this.#forgotten && has(before, event) && !has(after, event),
    )
  }

  /** Two devices changed the rule of an event that held this date. */
  #isRuleReplaced(key: string): boolean {
    const events = [...(this.#holders.get(key)?.keys() ?? [])]
    return events.some((event) =>
      this.#logs.some((one) => {
        const rule = this.#ruleOf(one, event)
        return this.#logs.some((other) => {
          const second = this.#ruleOf(other, event)
          return isConcurrent(one, other) && rule && second && rule !== second
        })
      }),
    )
  }

  #changesRule({ before, after }: Entry, event: string): boolean {
    const [was, is] = [fieldsIn(before, event), fieldsIn(after, event)]
    if (!was || !is) return false
    return toText(was.repeat ?? null) !== toText(is.repeat ?? null)
  }

  /** Two devices can make one part, under the id that is computed from its date. */
  #ruleOf({ before, after }: Entry, event: string): string | null {
    const [was, is] = [fieldsIn(before, event), fieldsIn(after, event)]
    const [then, now] = [
      toText(was?.repeat ?? null),
      toText(is?.repeat ?? null),
    ]
    return is && then !== now ? now : null
  }

  /** Its rule or its hour, which one of two edits writes last. */
  #movesDates({ before, after }: Entry, event: string): boolean {
    const [was, is] = [fieldsIn(before, event), fieldsIn(after, event)]
    if (!was || !is) return false
    return toText([was.repeat, was.time]) !== toText([is.repeat, is.time])
  }

  /** The edits that made it show know its event, and another device took that away. */
  #isGone(key: string, last: readonly Entry[]): boolean {
    return last.every((edit) =>
      (edit.is.get(key) ?? NONE).every(({ event, date, isRepeated }) => {
        const others = this.#logs.filter((one) => isConcurrent(one, edit))
        const isCovered = this.#logs.some(
          ({ seen, was, before, after }) =>
            seen.has(edit.id) &&
            has(before, event) &&
            !has(after, event) &&
            !was.get(key)?.some((one) => one.event === event),
        )
        // Deleted with its series, by a device where another part covered it.
        if (isRepeated && isCovered) return this.#accept("coveredPart")
        if (!has(this.#now, event))
          return (
            others.some(
              ({ before, after }) => has(before, event) && !has(after, event),
            ) &&
            (isRepeated
              ? this.#accept("seriesDeleted")
              : this.#isOffered(edit, event, key) &&
                this.#accept("dateDeleted"))
          )
        if (this.#isRuleReplaced(key)) return this.#accept("ruleReplaced")
        // Both made this one date an event, and the other gave it a rule, or another day.
        const isMoved =
          this.#now.calendar.dates.some((one) => one.event === event) &&
          others.some((one) => this.#movesDates(one, event))
        if (!isRepeated && isMoved) return this.#accept("ruleReplaced")
        if (!isRepeated || !date) return false
        const part = this.#now.parts.find(({ record }) => record === event)
        const next = this.#now.parts.find(
          ({ family, start }) => family === part?.family && start === part.end,
        )
        if (next && next.start <= date.day && this.#isUndoneStart(next.record))
          return this.#accept("undoneStart")
        if (others.some((one) => this.#changesRule(one, event)))
          return this.#accept("endedMeanwhile")
        // Now, or before a device gave this part the end that it saw.
        const isCoveredIn = ({ parts }: Screen) =>
          parts.some(
            ({ record, end }) =>
              record === event && end !== null && end <= date.day,
          )
        const screens = this.#logs
          .filter(({ seen }) => seen.has(edit.id))
          .map(({ before }) => before)
        return (
          [this.#now, ...screens].some(isCoveredIn) &&
          this.#accept("coveredPart")
        )
      }),
    )
  }

  /**
   * An event was deleted. What was typed on it, and nobody took away since, is in a line of
   * the device that typed it, with the rest of the event: its title, its time, its place,
   * its notes and its tasks. Or the deletion had seen it, or the student brought it back.
   */
  #isOffered(edit: Entry, event: string, key: string): boolean {
    const later = this.#logs.filter(
      ({ seen, device }) => seen.has(edit.id) && device === edit.device,
    )
    // The student may have typed again there, or taken it back.
    const { after } = later.findLast((one) => has(one.after, event)) ?? edit
    const fields = fieldsIn(after, event) ?? {}
    const typed = this.#typedOn(edit, fields, event, key).filter(
      (name) => !this.#isReplaced(edit, event, key, name),
    )
    // A task that was moved here is gone too when a deletion had seen it where it was.
    const tasks = tasksOn(after, event).filter(
      (text) =>
        !tasksOn(edit.before, event).includes(text) && !this.#isTaskGone(text),
    )
    const valueIn = (one: Fields | undefined, name: string) =>
      toText(one?.[name] ?? null)
    const isSeen = this.#logs.some(
      (one) =>
        has(one.before, event) &&
        !has(one.after, event) &&
        typed.every(
          (name) =>
            valueIn(fieldsIn(one.before, event), name) ===
            valueIn(fields, name),
        ) &&
        tasks.every((text) => tasksOn(one.before, event).includes(text)),
    )
    if (isSeen) return true
    // Another device typed in the same field since: the last one stays, as in any event.
    const others = this.#logs.filter(
      ({ id, after: then }) =>
        id !== edit.id && !edit.seen.has(id) && has(then, event),
    )
    const hasTyped = (one: { readonly fields: Fields }) =>
      typed.every((name) =>
        [
          fields,
          ...others
            .filter(
              ({ before, after: then }) =>
                valueIn(fieldsIn(before, event), name) !==
                valueIn(fieldsIn(then, event), name),
            )
            .map((other) => fieldsIn(other.after, event)),
        ].some((from) => valueIn(from, name) === valueIn(one.fields, name)),
      )
    // Brought back, it is an event like any other: only its device can change it unseen.
    const items = [this.#now, ...later.map(({ after: then }) => then)].flatMap(
      ({ records }) => [...records.values()],
    )
    const offered = this.#devices.flatMap(({ offers }) =>
      offers.flatMap((line) => [line, ...line.tasks]),
    )
    const isThere = (text: unknown) =>
      [...items, ...offered].some((one) => one.fields.text === text)
    if (!tasks.every(isThere)) return false
    if (typed.length === 0) return true
    const { offers = [] } =
      this.#devices.find(({ id }) => id === edit.device) ?? {}
    // An event that came back meanwhile has another id, and so has this line.
    // Another student can bring it back too, and change it then.
    const isBroughtBack = this.#logs.some(
      ({ did, seen, before, after: then }) =>
        did.do === "other" &&
        seen.has(edit.id) &&
        [...then.records].some(
          ([key, item]) => !before.records.has(key) && hasTyped(item),
        ),
    )
    return (
      isBroughtBack ||
      items.some(hasTyped) ||
      offers.some(
        (line) =>
          OFFERED.every((name) => name in line.fields) && hasTyped(line),
      )
    )
  }

  /** What an edit typed on this event. A new event starts as a copy of its date. */
  #typedOn(
    { before, was: shown }: Entry,
    fields: Fields,
    event: string,
    key: string,
  ): (typeof OFFERED)[number][] {
    const was = fieldsIn(before, event)
    const dates = shown.get(key)?.map((date) => readDate(date)) ?? []
    const now = readDate({ ...timeIn(fields), fields })
    return OFFERED.filter((name) =>
      was
        ? toText(was[name] ?? null) !== toText(fields[name] ?? null)
        : dates.some((one) => one[name] !== now[name]),
    )
  }

  /**
   * Typed again later on another device, and the deletion had seen that one (D02). A copy
   * of what was typed on the series wins over nothing, so there an earlier one counts too.
   */
  #isReplaced(edit: Entry, event: string, key: string, name: string): boolean {
    const later = this.#logs.filter((one) => {
      const fields = fieldsIn(one.after, event)
      return (
        fields !== undefined &&
        (one.id > edit.id ||
          (isCopyOn(edit, event) && !isCopyOn(one, event))) &&
        isConcurrent(one, edit) &&
        this.#typedOn(one, fields, event, key).some((typed) => typed === name)
      )
    })
    return this.#logs.some(
      ({ before, after, seen }) =>
        has(before, event) &&
        !has(after, event) &&
        later.some(({ id }) => seen.has(id)),
    )
  }

  /** The part that ends this one is a changed date, which an undo stopped repeating. */
  #isUndoneStart(event: string): boolean {
    return this.#logs.some(({ did, before, after }) => {
      const [was, is] = [fieldsIn(before, event), fieldsIn(after, event)]
      return (
        did.do === "undo" && Boolean(was && !was.partOf) && Boolean(is?.partOf)
      )
    })
  }

  /** Two of these series started on the same day, on some device. */
  #areTwins(series: ReadonlySet<string>): boolean {
    const screens = [
      this.#now,
      ...this.#logs.flatMap(({ before, after }) => [before, after]),
    ]
    return screens.some(({ parts }) => {
      const starts = parts
        .filter(({ record }) => series.has(record))
        .map(({ family, start }) => `${family} ${start}`)
      return new Set(starts).size < starts.length
    })
  }

  #isTwice(key: string, shown: readonly ShownDate[]): boolean {
    const series = new Set(
      shown.flatMap(({ event, series }) =>
        [event, ...series].flatMap((one) => this.#carriersOf(key, one)),
      ),
    )
    if (this.#areTwins(series)) return this.#accept("sameDayParts")
    if (shown.some((date) => this.#isBack(date)))
      return this.#accept("serverRestored")
    if (this.#isRuleReplaced(key)) return this.#accept("ruleReplaced")
    // A changed date names the series that its part has left since.
    const isDetached = shown.some(
      ({ event, isRepeated }) =>
        isRepeated && this.#logs.some((one) => leavesFamily(one, event)),
    )
    if (isDetached) return this.#accept("detachedPart")
    // The date took the name of a new rule, and is still an ordinary one of that part.
    const isPartNew = this.#logs.some((edit) =>
      [...series].some(
        (event) =>
          !has(edit.before, event) &&
          edit.after.parts.some(({ record }) => record === event) &&
          this.#logs.some(
            (one) =>
              isConcurrent(one, edit) &&
              [...series].some((other) => this.#changesRule(one, other)),
          ),
      ),
    )
    if (isPartNew) return this.#accept("partMadeMeanwhile")
    const lone = shown.filter(({ isRepeated }) => !isRepeated)
    const makersOf = ({ event }: ShownDate) =>
      this.#logs.filter(
        ({ was, is }) =>
          (is.get(key) ?? NONE).some(
            (one) => one.event === event && !one.isRepeated,
          ) &&
          !(was.get(key) ?? NONE).some(
            (one) => one.event === event && !one.isRepeated,
          ),
      )
    const kept = this.#logs.filter((edit) => endsRule(edit) && edit.is.has(key))
    // The event that was kept can repeat again since.
    const isJamais = lone
      .flatMap(makersOf)
      .some((one) => kept.some((edit) => isConcurrent(one, edit)))
    if (isJamais) return this.#accept("jamaisTwice")
    const [one, other] = lone
    const isPair =
      one &&
      other &&
      shown.length === 2 &&
      makersOf(one).some((a) => makersOf(other).some((b) => isConcurrent(a, b)))
    if (isPair) return this.#accept("twoEvents")
    return this.#areBackTwice(shown) && this.#accept("undoneMeanwhile")
  }

  /** Each was made again, by an undo or from an offer, and neither knew the other. */
  #areBackTwice(shown: readonly ShownDate[]): boolean {
    const undos = shown.map(({ event }) =>
      this.#logs.find(
        ({ did, before, after }) =>
          did.do !== "edit" && !has(before, event) && has(after, event),
      ),
    )
    return undos.every((one, index) =>
      undos
        .slice(index + 1)
        .every((other) => one && other && isConcurrent(one, other)),
    )
  }

  // --- For the message -------------------------------------------------------

  #historyOf(key: string): string[] {
    const read = (dates: Dates) =>
      (dates.get(key) ?? NONE)
        .map(
          (date) =>
            `${date.event}${date.isRepeated ? "*" : ""} ${Object.values(readDate(date)).join()}`,
        )
        .join(" + ")
    return this.#logs.map(({ id, device, did, seen, open, was, is }) => {
      const what = did.do === "edit" ? describe(did) : did.do
      const [before, after] = [read(was), read(is)]
      return [
        `  ${id}: device ${device}, after ${[...seen].join()}`,
        open && this.#keyOf(open),
        JSON.stringify(what),
        before === after ? "same" : `${before} -> ${after}`,
      ].join(", ")
    })
  }
}

/** Each date, once and as it was typed last. */
export function checkDates(
  story: Story,
  devices: readonly Holder[],
  now: Screen,
  keyOf: KeyOf,
  met: Met,
  accepted: ReadonlySet<number>,
): readonly string[] {
  const end = new End(story, devices, now, keyOf, met, accepted)
  end.check()
  return end.faults
}
