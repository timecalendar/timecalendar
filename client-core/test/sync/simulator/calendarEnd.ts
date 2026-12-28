import {
  DAY,
  dayOf,
  namesOf,
  ownerIn,
  partOfIn,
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
import type { DateOf, Repeat } from "../../../src/events"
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
  typedOnce:
    "accepted: a device typed on an event that shows once, and another, which had not seen it, gave that event a rule: each of its dates was deleted, or changed alone",
  deletedThenMoved:
    "accepted: a device deleted one date alone, and another, which had not seen it, gave the series a new rule that replaces its day: the date of that rule shows",
  taskHidden:
    "design: one device chose Jamais on a date and typed a task there, and another, which had not seen it, deleted that date: the task shows nowhere when a third one ended the series later, or the first one cut it after that date",
  keptThenMoved:
    "accepted: one device chose Jamais on the first date and moved it, another deleted the event that had changed this date, and Jamais was taken back: that day stays empty",
  hiddenDateBack:
    "design: one device chose Jamais on the first date, and another made a part of the series: a date of it that was deleted shows again",
  deletedDateBack:
    "design: a device deleted a date of a series, another deleted the series without having seen that, and one of the two took its deletion of the series back: the date shows again",
  deletedDateInPart:
    "design: a device deleted a date that was an event of its own, and another, which had not seen that, deleted the series or the following dates later: a part that it did not know shows the date again",
  startHidden:
    "design: a device made an event repeat, then deleted or moved its first date, and another one had written on that event: it shows on the next dates",
  serverRestored:
    "D02 of the sync, 3: the server came back from a backup, and the first device to sync decides",
  accountFull:
    "design: a full account refused a new item, and only the device where it was made has it",
  broughtBackTwice:
    "design: two devices brought one deleted event back, and only one of them had its rule: the first one to sync decides, and the other one offers its own again",
  // Dates to correct by hand, where all that was typed is still there. `design.md` does not
  // name them yet.
  restoredMeanwhile:
    "new risk: the server came back from a backup, and a device that did not know it changed all the dates: a changed date that another device gave back first keeps what it had",
  partMadeMeanwhile:
    "new risk: a device cut the series, and another changed it: the new part keeps what it was copied from",
  partOfDeletedSeries:
    "new risk: a device deleted the series, and not the part that another had just made of it",
  ruleReplaced:
    "new risk: two devices changed the rule, the day or the hour of one series: the last one stays, for all the dates",
  ownDateRuled:
    "design: one device made a date an event of its own, by a change or a task, and another gave that event a rule on other days: it shows on the dates of that rule",
  startedTwice:
    "accepted: two devices made one event repeat, and one of them then changed its first date alone: that date can show twice, once with the rule of the other device",
  dayOfRule:
    "new risk: a device moved an event while another made it repeat: only the hour moves",
  jamaisMoved:
    "new risk: a device chose Jamais on the first date while another gave the series other weekdays: the event goes to that day",
  endedMeanwhile:
    "new risk: a device ended the series earlier, or changed its rule, while an undo of another gave it these dates again",
  undoneMeanwhile:
    "new risk: two devices deleted one date, or its series, and one took it back, or brought it back from the offer: the date shows, twice when both did",
  detachedPart:
    "new risk: a part left another one of the same day, while a second device cut it, changed its rule or made one of its dates an event of its own: these dates show twice, or under the name of that part alone",
  twoEvents:
    "new risk: two devices took one date out of the series under two ids: it shows twice",
} as const
export type Accepted = keyof typeof ACCEPTED
export type Met = Map<Accepted, number>

type Dates = ReadonlyMap<string, readonly ShownDate[]>
type Entry = Log & { readonly was: Dates; readonly is: Dates }
type KeyOf = (date: Pick<ShownDate, "event" | "date">) => string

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

/** It is one of these, or had seen it. */
const knows = ({ id, seen }: Entry, one: Entry) =>
  id === one.id || seen.has(one.id)

/** This date shows otherwise after the edit: elsewhere, by another event, or not at all. */
function changesDate({ was, is }: Entry, key: string): boolean {
  const readIn = (dates: Dates) =>
    (dates.get(key) ?? NONE).map(({ event, startsAt }) => [event, startsAt])
  return toText(readIn(was)) !== toText(readIn(is))
}

const isDeletion = ({ did }: Entry) =>
  did.do === "edit" && did.edit.do === "delete"
/** The series ends the day before, whatever comes after. */
const isCut = ({ did }: Entry) =>
  did.do === "edit" && did.answer === "following"
const isAllDeleted = (edit: Entry) =>
  isDeletion(edit) && edit.did.do === "edit" && edit.did.answer === "all"
const endsRule = ({ did }: Entry) =>
  did.do === "edit" && did.edit.do === "change" && did.edit.repeat === null

/** An undo gives this date to an event that did not have it just before. */
const givesBack = ({ did, was, is }: Entry, key: string) =>
  did.do === "undo" &&
  (is.get(key) ?? NONE).some(
    ({ event }) => !was.get(key)?.some((one) => one.event === event),
  )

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
const valuesOn = (screen: Screen, event: string) =>
  toText(OFFERED.map((name) => fieldsIn(screen, event)?.[name] ?? null))
const readTyped = (screen: Screen, event: string) =>
  toText([
    valuesOn(screen, event),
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

const dayShown = ({ startsAt }: ShownDate) =>
  dayOf(Math.floor(wallAt(startsAt) / DAY))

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
  readonly #contested: Story["contested"]
  readonly #devices: readonly Holder[]
  /** The edits whose texts show nowhere, as `design.md` says: `calendarTexts.ts`. */
  readonly #accepted: ReadonlySet<number>

  constructor(
    { logs, forgotten, contested }: Story,
    devices: readonly Holder[],
    now: Screen,
    keyOf: KeyOf,
    met: Met,
    accepted: ReadonlySet<number>,
  ) {
    this.#accepted = accepted
    this.#forgotten = forgotten
    this.#contested = contested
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

  /**
   * Two edits did this, and neither had seen the other. `last`: those that left what is
   * looked at. One that had seen both of them does not leave it because of these two.
   */
  #isPair(
    last: readonly Entry[],
    isOne: (one: Entry) => boolean,
    isOther: (other: Entry, one: Entry) => boolean,
  ): boolean {
    return this.#logs.some(
      (one) =>
        isOne(one) &&
        this.#logs.some(
          (other) =>
            isConcurrent(one, other) &&
            isOther(other, one) &&
            !last.some((edit) => knows(edit, one) && knows(edit, other)),
        ),
    )
  }

  #isContested({ id }: Entry, event: string, field: string): boolean {
    const item = `personalEvent/${event}`
    const contested = this.#contested.get(id) ?? []
    return contested.some(({ key, name }) => key === item && name === field)
  }

  /**
   * A restore can have taken this back from all these edits. `isText`: from this one, as a
   * text that it wrote. One text says nothing of another one, nor of the days.
   */
  #isForgotten(
    last: readonly Entry[],
    isText: (edit: Entry) => boolean = () => false,
  ): boolean {
    const isAll = last.every((edit) => {
      const contested = this.#contested.get(edit.id) ?? []
      const isDay = contested.some(
        ({ name }) => !TEXTS.some((text) => text === name),
      )
      return isDay || isText(edit)
    })
    return last.length > 0 && isAll && this.#accept("serverRestored")
  }

  /** All the texts that it wrote on this event, or its day. */
  #isWritingForgotten(edit: Entry, event: string): boolean {
    const names = TEXTS.filter((name) => this.#isWrittenOn(edit, event, name))
    const areAll = names.every((name) => this.#isContested(edit, event, name))
    return this.#isForgotten([edit], () => names.length > 0 && areAll)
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
      const { did, open } = edit
      if (did.do !== "edit" || did.task === null || !open) return []
      const { task } = did
      const extra = [...this.#now.records].flatMap(([key, { fields }]) =>
        fields.text === task && !edit.after.records.has(key) ? [key] : [],
      )
      // An undo or an offer gives a task back under another id.
      const isMadeAgain = (key: string) =>
        this.#logs.some(
          (one) =>
            one.did.do !== "edit" &&
            !one.before.records.has(key) &&
            one.after.records.has(key),
        )
      return [
        ...extra
          .filter((key) => !isMadeAgain(key))
          .map((key) => `"${task}" is there again as ${key}`),
        ...this.#checkTask(edit, open, task),
      ]
    })
  }

  #checkTask(edit: Entry, open: ShownDate, task: string): string[] {
    const isTask = (one: string) =>
      this.#now.records.get(`task/${one}`)?.fields.text === task
    const { from, start } = this.#startOf(edit, open, isTask)
    if (this.#isTaskGone(task)) return []
    const found = this.#now.calendar.dates.filter(({ tasks }) =>
      tasks.some(isTask),
    )
    return found.flatMap((date) => {
      const to = this.#keyOf(date)
      if (to === from) return []
      const last = this.#lastOn(from)
      // The task was still there just before.
      const isThere = ({ before }: Entry) =>
        !hasTask(before, task) || this.#dateOf(before, task) === from
      const movers = this.#logs.filter(
        (one) =>
          one.id !== edit.id &&
          hasTask(one.before, task) &&
          ownerOf(one.before, task) !== ownerOf(one.after, task),
      )
      const isAlong = start.after.calendar.dates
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
            this.#isRuleReplaced(from, [...hides, ...movers], isThere) ||
            (this.#isStartHidden(edit, event, hides) &&
              this.#accept("startHidden"))
          )
        })
      const isRight = isAlong || this.#isFirstNow(date, { from, start, task })
      return isRight
        ? []
        : [`"${task}", typed by ${edit.id} on ${from}, is on ${to}`]
    })
  }

  /**
   * The tasks of a series show on its first date (D03). A student moved this one to before
   * the first date of then, after the task was there. Or it was deleted, and "Jamais" shows
   * it again once the event has a rule. The task is still on the series.
   */
  #isFirstNow(
    date: ShownDate,
    { from, start, task }: { from: string; start: Entry; task: string },
  ): boolean {
    const key = this.#keyOf(date)
    const startsIn = (dates: Dates) =>
      (dates.get(key) ?? NONE).map(({ startsAt }) => startsAt)
    // It goes to another event only with the date that it is on, when that date changes alone.
    const movers = this.#logs.filter(
      (one) =>
        one.id !== start.id &&
        knows(one, start) &&
        ownerOf(one.before, task) !== ownerOf(one.after, task),
    )
    const isKept =
      [start, ...movers].some(
        ({ after }) => ownerOf(after, task) === ownerOf(this.#now, task),
      ) &&
      movers.every(
        ({ before, after }) =>
          this.#dateOf(before, task) === this.#dateOf(after, task),
      )
    // It was the first one until it changed alone, and can be anywhere since.
    const mover = movers.findLast(
      ({ after }) => this.#dateOf(after, task) === key,
    )
    const dates = mover?.was ?? this.#dates
    const isBefore = (dates.get(from) ?? NONE).some(({ series, startsAt }) =>
      (dates.get(key) ?? NONE).some(
        (one) =>
          series.some((event) => one.series.includes(event)) &&
          one.startsAt < startsAt,
      ),
    )
    return (
      isKept &&
      isBefore &&
      this.#logs.some((one) => {
        const [was, is] = [startsIn(one.was), startsIn(one.is)]
        const isMoved =
          was.length > 0 &&
          !was.includes(date.startsAt) &&
          is.includes(date.startsAt) &&
          !knows(start, one)
        return isMoved || this.#showsHidden(one, key)
      })
    )
  }

  /**
   * Where the task was typed. Or the first date of the series that its event became later:
   * its days have new names, also when one of them is the day of before.
   */
  #startOf(
    typing: Entry,
    open: ShownDate,
    isTask: (id: string) => boolean,
  ): { from: string; start: Entry } {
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
    if (!start || !date) return { from: this.#keyOf(open), start: typing }
    return { from: this.#keyOf(date), start }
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
    // Or the student hid this date afterwards, with what was typed on it, and it stayed so.
    const isBackSince = ({ id }: Entry) =>
      this.#logs.some(
        ({ did, seen, was, is }) =>
          did.do === "undo" && seen.has(id) && !was.has(key) && is.has(key),
      )
    const isHidden = ({ id, is }: Entry) =>
      this.#logs.some(
        (one) =>
          one.seen.has(id) &&
          is.has(key) &&
          one.was.has(key) &&
          !one.is.has(key) &&
          !isBackSince(one),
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
      if (name !== "time" || !last.some(isOther)) return []
      const isMerged = carriers.some((event) =>
        date.isRepeated
          ? this.#isPair(
              last,
              (one) =>
                !fieldsIn(one.before, event)?.repeat &&
                this.#movesDates(one, event),
              ({ before, after }) => isEnded(after, before, event),
            )
          : this.#isPair(
              last,
              ({ before, after }) => isEnded(before, after, event),
              (other) => this.#movesDates(other, event),
            ),
      )
      if (isMerged) {
        this.#accept(date.isRepeated ? "dayOfRule" : "jamaisMoved")
        return []
      }
      // It moved while it showed once, and has its rule back: the rule says the day.
      const isMovedOnce = (event: string) =>
        last.every(
          (one) =>
            has(one.before, event) &&
            !fieldsIn(one.before, event)?.repeat &&
            this.#movesDates(one, event),
        )
      const isDayOfOldRule = carriers.some(
        (event) => isMovedOnce(event) && this.#isRuleBack(event),
      )
      if (date.isRepeated && isDayOfOldRule) {
        this.#accept("serverRestored")
        return []
      }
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
    const isTextContested = (edit: Entry) =>
      (edit.is.get(key) ?? NONE).some(({ event }) =>
        this.#isContested(edit, event, name),
      )
    const isAccepted = last.every((edit) => {
      if (edit.shown.has(value)) return true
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
      const isMovedTwice = carriers.some(
        (event) =>
          this.#movesDates(edit, event) &&
          others.some((one) => this.#movesDates(one, event)),
      )
      if (name === "time" && isMovedTwice) return this.#accept("ruleReplaced")
      // The others of `last` can have lost this date in another way.
      return last.length > 1 && this.#isForgotten([edit], isTextContested)
    })
    if (isAccepted || this.#isForgotten(last, isTextContested)) return []
    if (this.#isBack(date)) {
      this.#accept("serverRestored")
      return []
    }
    // The event that said it is deleted, and a part gives this date again.
    const isUncovered = last.every(({ is }) =>
      (is.get(key) ?? NONE).every((one) => !has(this.#now, one.event)),
    )
    const isMadeUnseen = this.#isPair(
      [],
      ({ before, after }) => !has(before, date.event) && has(after, date.event),
      (one) => isDeletion(one) && changesDate(one, key),
    )
    if (isUncovered && date.isRepeated && isMadeUnseen) {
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
    if (this.#isDetached(key, last, [date.event])) {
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
    const isOldIn = (dates: Dates) =>
      (dates.get(key) ?? NONE).some((one) => readDate(one)[name] === value)
    return (
      this.#forgotten > 0 &&
      this.#logs.some(
        ({ id, device, seen, before, after }) =>
          seen.has(edit.id) &&
          !has(before, event) &&
          has(after, event) &&
          // Its device has shown nothing else since then.
          this.#logs.every(
            (one) =>
              one.device !== device ||
              one.id < this.#forgotten ||
              one.id > id ||
              isOldIn(one.was),
          ),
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
      if (shows.every((edit) => this.#isRenamed(key, edit))) return []
      if (own.length === 0 && hides.length > 0) {
        const isEndedOver = (undo: Entry, end: Entry) =>
          givesBack(undo, key) &&
          (end.was.get(key) ?? NONE).some(
            ({ event }) =>
              this.#changesRule(end, event) ||
              // Its first date was an event of its own already.
              (endsRule(end) && !has(end.after, event)),
          )
        const pair = shows.flatMap((one) => hides.map((two) => [one, two]))
        const areCuts = pair.every((both) => both.every(isCut))
        if (areCuts) this.#accept("twoCuts")
        else if (!this.#isInRule(key) && this.#isRuleReplaced(key, last))
          this.#accept("ruleReplaced")
        else if (
          !this.#isInRule(key) &&
          pair.every(([one, other]) => one && other && isEndedOver(one, other))
        )
          this.#accept("endedMeanwhile")
        else if (
          this.#isPair(
            last,
            (one) => this.#makesPartFor(one, key),
            (one) => last.includes(one),
          )
        )
          this.#accept("partMadeMeanwhile")
        else return say("shows no more")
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
    const isMore = shown.length > 1 && shown.length > most
    if (isMore && !this.#isTwice(key, shown, last)) return say("shows twice")
    return []
  }

  /** What was typed on the event of a date while another device deleted that event. */
  #checkDeleted(key: string, hides: readonly Entry[]): string[] {
    const isUnseen = (one: Entry) => isUnseenBy(hides, one)
    const typed = this.#logs.filter(isUnseen).flatMap((edit) =>
      (edit.is.get(key) ?? NONE).flatMap(({ event, isRepeated }) => {
        const isTyped =
          has(edit.before, event) &&
          this.#isTypedOn(edit, event) &&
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
        return this.#isWritingForgotten(edit, edit.event) ||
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
    // It hid nothing: a restore gave back the very event that it deleted.
    const isTakenAway = (event: string) =>
      hides.every(
        (one) =>
          !isDeletion(one) ||
          (has(one.before, event) && !has(one.after, event)),
      )
    return this.#logs
      .filter((one) => isUnseenBy(hides, one))
      .flatMap((edit) =>
        (edit.is.get(key) ?? NONE)
          .filter(
            ({ event, isRepeated }) =>
              !isRepeated &&
              has(this.#now, event) &&
              !isTakenAway(event) &&
              !this.#isAcceptedOn(edit, event) &&
              !isCopyOn(edit, event) &&
              this.#isTypedOn(edit, event) &&
              !this.#isTakenBack(edit, event),
          )
          .flatMap(({ event }) => {
            const isCovered =
              this.#now.calendar.silent.includes(event) &&
              this.#now.parts.some(({ record, end }) => record === event && end)
            if (isCovered) this.#accept("coveredPart")
            else if (this.#isStartHidden(edit, event, hides))
              this.#accept("startHidden")
            else if (
              hasNoText(edit) &&
              this.#isRuleReplaced(key, [edit, ...hides])
            )
              this.#accept("ruleReplaced")
            else if (!this.#isWritingForgotten(edit, event)) {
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

  /** A task that a student deleted since is not there to lose. */
  #isTypedOn({ before, after }: Entry, event: string): boolean {
    const old = tasksOn(before, event)
    return (
      valuesOn(before, event) !== valuesOn(after, event) ||
      tasksOn(after, event).some(
        (text) => !old.includes(text) && !this.#isTaskGone(text),
      )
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
   * ones, or moved it alone, and neither had seen the other. Or the device that typed knew it,
   * and showed the event all the same: once, it has no date to hide. Both write on one id: all
   * of it is on the dates that are left.
   */
  #isStartHidden(edit: Entry, event: string, hides: readonly Entry[]): boolean {
    const ruleIn = (screen: Screen) => fieldsIn(screen, event)?.repeat ?? null
    const removals = hides.filter(
      (one) =>
        one.did.do === "edit" &&
        (one.did.answer === "this" || (isDeletion(one) && isCut(one))),
    )
    const isOnceKnowing = (one: Entry) =>
      edit.seen.has(one.id) &&
      has(edit.before, event) &&
      ruleIn(edit.before) === null
    const areStarts =
      removals.length > 0 &&
      removals.every(
        (one) =>
          (isConcurrent(one, edit) || isOnceKnowing(one)) &&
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
      (isRuledUnseen || this.#isRuleBack(event)) &&
      !others.some(isDeletion) &&
      isShown &&
      isWhole
    )
  }

  /**
   * The backup of the server had the rule that "Jamais" took away. So had another device just
   * then, this very one: with "Jamais" on all of them, they give it back to the account.
   */
  #isRuleBack(event: string): boolean {
    const rule = fieldsIn(this.#now, event)?.repeat
    const isHeld = ({ id }: Entry) =>
      this.#contested
        .get(id)
        ?.some(
          ({ key, name, values }) =>
            key === `personalEvent/${event}` &&
            name === "repeat" &&
            values.includes(toText(rule)),
        )
    return (
      Boolean(rule) &&
      this.#logs.some(
        (one) =>
          one.id < this.#forgotten &&
          isEnded(one.before, one.after, event) &&
          isHeld(one),
      )
    )
  }

  /** The date where this task shows. */
  #dateOf({ records, calendar }: Screen, text: unknown): string | undefined {
    const isIt = (task: string) =>
      records.get(`task/${task}`)?.fields.text === text
    const date = calendar.dates.find(({ tasks }) => tasks.some(isIt))
    return date && this.#keyOf(date)
  }

  /** A student who had it on the screen changed that date alone: it is still there. */
  #isTaskMoved({ id }: Entry, text: unknown): boolean {
    const moves = this.#logs.filter(
      ({ before, after }) => ownerOf(before, text) !== ownerOf(after, text),
    )
    return (
      moves.some(({ seen }) => seen.has(id)) &&
      moves.every(
        (one) =>
          one.id === id ||
          (one.seen.has(id) &&
            this.#dateOf(one.before, text) === this.#dateOf(one.after, text)),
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
    if (this.#isGivenBack(key, date, last))
      return this.#accept("hiddenDateBack")
    if (last.every(isDeletion) && this.#isBackWithOthers(key, date.event))
      return this.#accept("deletedDateBack")
    if (last.every(isDeletion) && this.#isBackInPart(key, date))
      return this.#accept("deletedDateInPart")
    const part = this.#now.parts.find(({ record }) => record === date.event)
    /** Another part of now starts on the same day, and this device did not have both. */
    const isTwinOf = (seen: Screen) =>
      this.#now.parts.some(
        (one) =>
          one !== part &&
          one.family === part?.family &&
          one.start === part.start &&
          !(has(seen, one.record) && has(seen, part.record)),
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
      const isEnder = (one: Entry) =>
        endsRule(one) && eventsOf(one.is).includes(date.event)
      if (others.some(isEnder)) return this.#accept("jamaisKept")
      if (this.#isRuleReplaced(key, [edit])) return this.#accept("ruleReplaced")
      if (others.some((one) => this.#isMovedUnseen(key, date, edit, one)))
        return this.#accept("deletedThenMoved")
      if (this.#isUndoneStart(date.event)) return this.#accept("undoneStart")
      if (part && others.some((one) => this.#isMovedPast(part, one, edit)))
        return this.#accept("partMadeMeanwhile")
      if (isTwinOf(edit.before)) return this.#accept("sameDayParts")
      if (this.#isDetached(key, [edit], carriers))
        return this.#accept("detachedPart")
      const isTakenBack =
        isDeletion(edit) &&
        others.some(
          (one) =>
            givesBack(one, key) &&
            !one.was.has(key) &&
            this.#deletionUndoneBy(one) !== null,
        )
      if (isTakenBack) return this.#accept("undoneMeanwhile")
      const isCovered =
        date.isRepeated &&
        !eventsOf(edit.was).includes(date.event) &&
        edit.after.parts.some(
          ({ record, end }) =>
            record === date.event &&
            end !== null &&
            end <= (date.date?.day ?? ""),
        )
      return (
        (isCovered || this.#isUncovered(date)) && this.#accept("coveredPart")
      )
    })
  }

  #isHidden({ records }: Screen, key: string): boolean {
    return [...records.values()].some(
      ({ kind, fields }) =>
        kind === "dateMark" &&
        fields.hidden === true &&
        this.#keyOf({ event: "", date: fields.date as DateOf }) === key,
    )
  }

  /** "Jamais" on the first date sets the hidden dates of its series back to visible (D03). */
  #showsHidden(one: Entry, key: string): boolean {
    return (
      endsRule(one) &&
      !one.was.has(key) &&
      this.#isHidden(one.before, key) &&
      !this.#isHidden(one.after, key)
    )
  }

  /** The edit that this undo takes back. */
  #editUndoneBy(undo: Entry): Entry | undefined {
    if (undo.did.do !== "undo") return undefined
    return this.#logs.findLast(
      ({ id, device, did }) =>
        id < undo.id && device === undo.device && did.do === "edit",
    )
  }

  #deletionUndoneBy(undo: Entry): Entry | null {
    const undone = this.#editUndoneBy(undo)
    return undone && isDeletion(undone) ? undone : null
  }

  /**
   * This date was deleted alone. Another device, which had not seen that, deleted several
   * dates, and this one too. That deletion was taken back, or the one of the event of now:
   * not one that was over before this date was deleted.
   */
  #isBackWithOthers(key: string, event: string): boolean {
    const deletions = this.#logs.filter(isDeletion)
    const isAlone = ({ did }: Entry) =>
      did.do === "edit" && did.answer === "this"
    const isStanding = ({ id }: Entry) =>
      !this.#logs.some((one) => one.seen.has(id) && givesBack(one, key))
    const alone = deletions.filter(
      (one) => isAlone(one) && one.was.has(key) && isStanding(one),
    )
    const several = deletions.filter(
      (one) => !isAlone(one) && one.was.has(key) && !one.is.has(key),
    )
    return (
      alone.length > 0 &&
      alone.every((one) => several.some((other) => isConcurrent(one, other))) &&
      this.#logs.some((undo) => {
        const undone = this.#deletionUndoneBy(undo)
        const isBack = has(undo.after, event) && !has(undo.before, event)
        if (!undone || alone.some(({ seen }) => seen.has(undone.id)))
          return false
        return isBack || several.includes(undone)
      })
    )
  }

  /**
   * Each time that this date was deleted alone, it was an event of its own, and another device,
   * which had not seen that, deleted the series or the following dates later. The date became
   * visible with it, in a part that this device did not know. A date that is deleted last stays
   * deleted.
   */
  #isBackInPart(key: string, { event, isRepeated }: ShownDate): boolean {
    const alone = this.#logs.filter(
      (one) =>
        isDeletion(one) &&
        one.did.do === "edit" &&
        one.did.answer === "this" &&
        one.was.has(key) &&
        // Not another date of the same series.
        !one.is.has(key),
    )
    const showsLater = (one: Entry, other: Entry) =>
      isDeletion(other) &&
      (isAllDeleted(other) || isCut(other)) &&
      other.id > one.id &&
      isConcurrent(one, other) &&
      !has(other.before, event) &&
      this.#isHidden(other.before, key) &&
      !this.#isHidden(other.after, key)
    return (
      isRepeated &&
      alone.length > 0 &&
      alone.every(
        (one) =>
          one.was.get(key)?.every((date) => !date.isRepeated) &&
          this.#logs.some((other) => showsLater(one, other)),
      )
    )
  }

  /**
   * "Jamais" gives this date back, and another device had made the part that shows it, unseen.
   * The date was deleted before that part was made, or in it. Who deletes it with "Jamais"
   * on the screen does not see it again.
   */
  #isGivenBack(
    key: string,
    { event, date }: ShownDate,
    last: readonly Entry[],
  ): boolean {
    if (!date || (this.#dates.get(key) ?? NONE).length !== 1) return false
    const isDeletedInIt = last.some(
      (edit) => isDeletion(edit) && has(edit.before, event),
    )
    const makers = this.#logs.filter(
      ({ before, after, was }) =>
        !has(before, event) &&
        Boolean(fieldsIn(after, event)?.repeat) &&
        (isDeletedInIt || (this.#isHidden(before, key) && !was.has(key))),
    )
    return this.#logs.some(
      (one) =>
        this.#showsHidden(one, key) &&
        last.every(({ seen }) => !seen.has(one.id)) &&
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

  /** It made a part of a family that gives this date, or gave it once. */
  #makesPartFor({ before, after }: Entry, key: string): boolean {
    const families = this.#logs.flatMap(({ was, is }) =>
      [was, is].flatMap((dates) =>
        (dates.get(key) ?? NONE).map(({ event, date }) => date?.event ?? event),
      ),
    )
    return after.parts.some(
      ({ record, family }) => !has(before, record) && families.includes(family),
    )
  }

  /** The account forgot that this event was deleted. */
  #isBack({ event }: ShownDate): boolean {
    return this.#logs.some(
      ({ id, before, after }) =>
        id < this.#forgotten && has(before, event) && !has(after, event),
    )
  }

  /**
   * A student deleted this day alone, and did not take that back. The day counts as deleted
   * when nothing was left of it: "Jamais" can show a changed date twice.
   */
  #isDayDeleted(day: string): boolean {
    return this.#logs.some((one) => {
      const { did, open } = one
      if (did.do !== "edit" || did.answer !== "this" || !isDeletion(one))
        return false
      if (!open || open.date?.day !== day) return false
      const key = this.#keyOf(open)
      // A changed date can have moved, and a series too.
      const isLeft = (date: ShownDate) =>
        [day, dayShown(open)].includes(dayShown(date))
      if (one.is.get(key)?.some(isLeft)) return false
      return !this.#logs.some(
        (later) => later.seen.has(one.id) && givesBack(later, key),
      )
    })
  }

  /** A series would show this date, and something else hides it: not its rule. */
  #isInRule(key: string): boolean {
    return this.#now.parts.some((part) =>
      namesOf(part).some(
        (day) =>
          !this.#isDayDeleted(day) &&
          this.#keyOf({
            event: part.record,
            date: { event: part.family, day },
          }) === key,
      ),
    )
  }

  /** Two devices changed the rule of an event, and one of them this date of it. */
  #isRuleReplaced(
    key: string,
    last: readonly Entry[],
    isCause: (one: Entry) => boolean = () => true,
  ): boolean {
    const events = [...(this.#holders.get(key)?.keys() ?? [])]
    const rulesOf = (one: Entry) =>
      events.map((event) => this.#ruleOf(one, event))
    return this.#isPair(
      last,
      (one) => rulesOf(one).some((rule) => rule !== null),
      (other, one) => {
        const isChanged = [one, other].some(
          (edit) =>
            (changesDate(edit, key) || this.#showsHidden(edit, key)) &&
            isCause(edit),
        )
        if (!isChanged) return false
        const rules = rulesOf(one)
        return rulesOf(other).some(
          (rule, index) =>
            rule !== null && rules[index] !== null && rule !== rules[index],
        )
      },
    )
  }

  /**
   * One deleted this date, an event of its own. The other gave the series the rule of now,
   * and the event the name of the day where the date shows: the deletion did not know it.
   */
  #isMovedUnseen(
    key: string,
    { event, date, isRepeated }: ShownDate,
    deletion: Entry,
    move: Entry,
  ): boolean {
    const { did, was } = deletion
    const [own] = (was.get(key) ?? NONE).filter((one) => !one.isRepeated)
    const isAlone = did.do === "edit" && did.answer === "this"
    if (!isRepeated || !date || !own || !isAlone || !isDeletion(deletion))
      return false
    const ruleIn = (screen: Screen) =>
      toText(fieldsIn(screen, event)?.repeat ?? null)
    const dayIn = (screen: Screen) =>
      partOfIn(fieldsIn(screen, own.event) ?? {})?.day
    return (
      this.#changesRule(move, event) &&
      ruleIn(move.after) === ruleIn(this.#now) &&
      dayIn(move.after) === date.day &&
      dayIn(move.before) === dayIn(deletion.before) &&
      dayIn(move.before) !== date.day
    )
  }

  /**
   * A part left another one of the same day. A second device cut it, or made one of its
   * dates an event of its own.
   */
  #isDetached(
    key: string,
    last: readonly Entry[],
    events: Iterable<string>,
  ): boolean {
    const parts = [...events]
    const isOwn = (dates: Dates) =>
      (dates.get(key) ?? NONE).some(({ isRepeated }) => !isRepeated)
    return this.#isPair(
      last,
      (one) => parts.some((event) => leavesFamily(one, event)),
      (other) =>
        this.#makesPartFor(other, key) ||
        (isOwn(other.is) && !isOwn(other.was)),
    )
  }

  /**
   * A part left another one of the same day, while a second device gave it a rule on these
   * days. They have the name of that part alone since, each once and at the same hour.
   */
  #isRenamed(key: string, edit: Entry): boolean {
    const given = edit.is.get(key) ?? NONE
    const isThere = ({ event, isRepeated, startsAt, endsAt }: ShownDate) =>
      isRepeated &&
      this.#changesRule(edit, event) &&
      this.#logs.some(
        (one) => isConcurrent(one, edit) && leavesFamily(one, event),
      ) &&
      this.#now.calendar.dates.filter(
        (date) =>
          date.event === event &&
          date.startsAt === startsAt &&
          date.endsAt === endsAt,
      ).length === 1
    return given.every(isThere) && this.#accept("detachedPart")
  }

  #changesRule({ before, after }: Entry, event: string): boolean {
    const [was, is] = [fieldsIn(before, event), fieldsIn(after, event)]
    if (!was || !is) return false
    return toText(was.repeat ?? null) !== toText(is.repeat ?? null)
  }

  /**
   * Two devices can make one part, under the id that is computed from its date. "Jamais"
   * deletes a series whose first date was an event of its own already.
   */
  #ruleOf(edit: Entry, event: string): string | null {
    const { before, after } = edit
    const [was, is] = [fieldsIn(before, event), fieldsIn(after, event)]
    const [then, now] = [
      toText(was?.repeat ?? null),
      toText(is?.repeat ?? null),
    ]
    return (is || endsRule(edit)) && then !== now ? now : null
  }

  /** Its rule or its hour, which one of two edits writes last. */
  #movesDates({ before, after }: Entry, event: string): boolean {
    const [was, is] = [fieldsIn(before, event), fieldsIn(after, event)]
    if (!was || !is) return false
    return toText([was.repeat, was.time]) !== toText([is.repeat, is.time])
  }

  /**
   * The event that "Jamais" kept shows on another day than the changed date. The deletion of
   * that one then hides its day, and another device takes "Jamais" back without knowing it.
   */
  #isKeptElsewhere(
    edit: Entry,
    event: string,
    others: readonly Entry[],
  ): boolean {
    const { did, before, after } = edit
    if (did.do !== "edit" || did.answer !== "this" || !isDeletion(edit))
      return false
    const dayIn = (screen: Screen, id: string) => {
      const date = screen.calendar.dates.find((one) => one.event === id)
      return date && dayShown(date)
    }
    const changed = partOfIn(fieldsIn(before, did.open.event) ?? {})
    const kept = dayIn(after, event)
    return (
      changed?.event === event &&
      kept !== undefined &&
      ![changed.day, dayIn(before, did.open.event)].includes(kept) &&
      others.some((one) => {
        const undone = this.#editUndoneBy(one)
        return undone && endsRule(undone) && this.#changesRule(undone, event)
      })
    )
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
        // Another device made the event repeat too, from the same day and in a new family.
        const startIn = ({ parts }: Screen) =>
          parts.find(({ record }) => record === event)?.start
        const isRenamed =
          startIn(edit.after) === startIn(this.#now) &&
          this.#now.calendar.dates.some(
            (one) =>
              one.isRepeated &&
              one.event === event &&
              one.date?.day === date?.day &&
              one.date?.event !== date?.event,
          )
        if (isRepeated && isRenamed) return true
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
        const isInRule = this.#isInRule(key)
        const isStart = this.#now.parts.some(
          ({ record, family, start }) =>
            family === date?.event &&
            start === date.day &&
            this.#isUndoneStart(record),
        )
        if (isStart) return this.#accept("undoneStart")
        if (!isInRule && this.#isRuleReplaced(key, [edit]))
          return this.#accept("ruleReplaced")
        // Both made this one date an event, and the other gave it a rule, or another day.
        const isMade = !has(edit.before, event) && !endsRule(edit)
        const isMoved =
          (!has(edit.before, event) || this.#movesDates(edit, event)) &&
          this.#now.calendar.dates.some((one) => one.event === event) &&
          others.some((one) =>
            isMade
              ? this.#changesRule(one, event)
              : this.#movesDates(one, event),
          )
        if (!isRepeated && !isInRule && isMoved)
          return this.#accept(isMade ? "ownDateRuled" : "ruleReplaced")
        if (!isInRule && this.#isKeptElsewhere(edit, event, others))
          return this.#accept("keptThenMoved")
        if (!isRepeated || !date) return false
        if (this.#isOfferedAgain(edit, event))
          return this.#accept("broughtBackTwice")
        const part = this.#now.parts.find(({ record }) => record === event)
        const next = this.#now.parts.find(
          ({ family, start }) => family === part?.family && start === part.end,
        )
        if (next && next.start <= date.day && this.#isUndoneStart(next.record))
          return this.#accept("undoneStart")
        const isRuled = others.some((one) => this.#changesRule(one, event))
        if (!isInRule && givesBack(edit, key) && isRuled)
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
   * This device brought a deleted event back with its rule, and another one had brought it
   * back unseen, once: the line of the first one is open again, with all its fields.
   */
  #isOfferedAgain(edit: Entry, event: string): boolean {
    const isMade = ({ did, before, after }: Entry) =>
      did.do === "other" && !has(before, event) && has(after, event)
    // The exam mark is not in it.
    const fields = Object.entries(fieldsIn(edit.after, event) ?? {}).filter(
      ([name]) => name !== "exam",
    )
    const { offers = [] } =
      this.#devices.find(({ id }) => id === edit.device) ?? {}
    return (
      isMade(edit) &&
      has(this.#now, event) &&
      !fieldsIn(this.#now, event)?.repeat &&
      this.#logs.some(
        (one) =>
          isConcurrent(one, edit) &&
          isMade(one) &&
          !fieldsIn(one.after, event)?.repeat,
      ) &&
      offers.some(
        (line) =>
          !line.closed &&
          fields.every(
            ([name, value]) =>
              toText(line.fields[name] ?? null) === toText(value),
          ),
      )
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
          // An event without a place or a note was never given one.
          OFFERED.every((name) => name in line.fields || !(name in fields)) &&
          hasTyped(line),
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

  /**
   * This part is a changed date, which an undo stopped repeating, and another device, which
   * had not seen that, changed its rule.
   */
  #isUndoneStart(event: string): boolean {
    return this.#isPair(
      [],
      ({ did, before, after }) => {
        const [was, is] = [fieldsIn(before, event), fieldsIn(after, event)]
        const isNamedAgain = Boolean(was && !was.partOf && is?.partOf)
        return did.do === "undo" && isNamedAgain
      },
      (other) => this.#changesRule(other, event),
    )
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

  /**
   * A device made this event repeat, then changed this date alone. A restore took the rule
   * back, and the event shows once again.
   */
  #isRuleForgotten(
    { event, isRepeated }: ShownDate,
    last: readonly Entry[],
  ): boolean {
    const rule = toText(fieldsIn(this.#now, event)?.repeat ?? null)
    const makers = this.#logs.filter((one) => {
      const made = this.#ruleOf(one, event)
      return (
        made !== null &&
        made !== rule &&
        this.#isContested(one, event, "repeat")
      )
    })
    return (
      !isRepeated &&
      last.every((edit) => makers.some((one) => knows(edit, one)))
    )
  }

  #isTwice(
    key: string,
    shown: readonly ShownDate[],
    last: readonly Entry[],
  ): boolean {
    const series = new Set(
      shown.flatMap(({ event, series }) =>
        [event, ...series].flatMap((one) => this.#carriersOf(key, one)),
      ),
    )
    if (this.#areTwins(series)) return this.#accept("sameDayParts")
    if (shown.some((date) => this.#isBack(date)))
      return this.#accept("serverRestored")
    const isRuleForgotten = shown.some((date) =>
      this.#isRuleForgotten(date, last),
    )
    if (shown.length === 2 && isRuleForgotten)
      return this.#accept("serverRestored")
    if (this.#isRuleReplaced(key, last)) return this.#accept("ruleReplaced")
    if (this.#isFirstDateOwn(shown)) return this.#accept("startedTwice")
    // A changed date names the series that its part has left since.
    if (this.#isDetached(key, last, series)) return this.#accept("detachedPart")
    // The date took the name of a new rule, and is still an ordinary one of that part.
    const isPartNew = this.#isPair(
      last,
      ({ before, after }) =>
        after.parts.some(
          ({ record }) => series.has(record) && !has(before, record),
        ),
      (other) => [...series].some((event) => this.#changesRule(other, event)),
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
    // Each of the two can repeat again since.
    const isJamais = shown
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

  /**
   * Two devices made one event repeat, and one of them then made the first date an event of
   * its own. The rule of now is the one of the other device, which gives a first date too.
   */
  #isFirstDateOwn(shown: readonly ShownDate[]): boolean {
    const given = shown.find(({ isRepeated }) => isRepeated)
    const own = shown.find(({ isRepeated }) => !isRepeated)
    if (shown.length !== 2 || !given || !own) return false
    const ruleIn = (screen: Screen) =>
      fieldsIn(screen, given.event)?.repeat as Repeat | null | undefined
    const starters = this.#logs.filter(
      ({ before, after }) =>
        has(before, given.event) && !ruleIn(before) && ruleIn(after),
    )
    const maker = this.#logs.find(
      ({ before, after }) => !has(before, own.event) && has(after, own.event),
    )
    const rule = ruleIn(this.#now)
    return starters.some(
      (one) =>
        toText(ruleIn(one.after)) === toText(rule) &&
        given.date?.day === rule?.from &&
        maker !== undefined &&
        isConcurrent(one, maker) &&
        starters.some(
          (other) =>
            isConcurrent(one, other) &&
            maker.seen.has(other.id) &&
            ruleIn(other.after)?.from === own.date?.day,
        ),
    )
  }

  /** Each was made again, by an undo or from an offer, and neither knew the other. */
  #areBackTwice(shown: readonly ShownDate[]): boolean {
    const makers = shown.map(({ event }) =>
      this.#logs.find(
        ({ before, after }) => !has(before, event) && has(after, event),
      ),
    )
    return (
      makers.some((one) => one && one.did.do !== "edit") &&
      makers.every((one, index) =>
        makers
          .slice(index + 1)
          .every((other) => one && other && isConcurrent(one, other)),
      )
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
