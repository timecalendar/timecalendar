import type {
  DateOf,
  Day,
  OpenDate,
  Repeat,
  SeriesAnswer,
} from "../../../src/events"
import type { LocalRecord } from "../../../src/sync/contract"
import {
  addDays,
  type Calendar,
  dayOf,
  hasName,
  gives,
  instantOf,
  keyOfDate,
  namesOf,
  numberOf,
  ownerIn,
  type Part,
  type Read,
  READ,
  readCalendar,
  readDate,
  readParts,
  type ShownDate,
  textOfTime,
  timeOn,
  wallAt,
  weekdayOf,
} from "./calendar"
import type { Form } from "./plannedEdits"
import { toText } from "./toText"

// What one change of a date must leave on the screen of the device where the student made
// it, as D03 says it. Written apart from `planSeriesEdit`, which the judge checks with it.

const DAY = 24 * 60 * 60 * 1000
const FAR = Date.UTC(2027, 5, 1)

export type Records = ReadonlyMap<string, LocalRecord>

/** What the device held, and the calendar that the student read of it. */
export type Screen = {
  readonly records: Records
  readonly calendar: Calendar
  readonly parts: readonly Part[]
}
export const screenOf = (records: Records): Screen => ({
  records,
  calendar: readCalendar(records.values()),
  parts: readParts(records.values()),
})

export type PlannedEdit = Pick<Form, "edit" | "task"> & {
  readonly open: OpenDate
  readonly answer: SeriesAnswer
}

type Values = Record<Read, string>
type ChangeForm = Extract<Form["edit"], { do: "change" }>

const nameOf = ({ date }: ShownDate): Day => date?.day ?? ""
const isOpen =
  ({ open }: Pick<PlannedEdit, "open">) =>
  ({ event, isRepeated, date }: ShownDate) =>
    event === open.event && (!isRepeated || date?.day === open.day)

/** The date that the student had open. */
export const findOpen = ({ calendar }: Screen, edit: PlannedEdit) =>
  calendar.dates.find(isOpen(edit))

const dayIn = ({ startsAt }: Pick<ShownDate, "startsAt">) =>
  Math.floor(wallAt(startsAt) / DAY)

/**
 * The date that the student chose when the form opened, where it is now. An event that
 * showed once is the same one on any day, and a date of a series only on its own day.
 */
export function findChosen(
  then: Screen,
  on: Pick<ShownDate, "event" | "startsAt">,
  now: Screen,
): OpenDate | null {
  // By its hour on the screen: the name that the app gives it can be wrong.
  const chosen = then.calendar.dates.find(
    ({ event, startsAt }) => event === on.event && startsAt === on.startsAt,
  )
  if (!chosen) return null
  const found = now.calendar.dates.find(
    (one) =>
      one.event === chosen.event &&
      (one.isRepeated ? dayIn(one) === dayIn(chosen) : !chosen.isRepeated),
  )
  return found ? { event: found.event, day: found.date?.day ?? null } : null
}

const wallDay = (at: number) => Math.floor(wallAt(at) / DAY)

/**
 * The date that was open, held by the same event on the same day. An event of one date is
 * found on another day too, by an edit that asks first (`isAsked`).
 */
export const findStill = (
  { calendar }: Screen,
  seen: Pick<ShownDate, "event" | "isRepeated" | "startsAt">,
  isAsked: boolean,
): ShownDate | undefined =>
  calendar.dates.find(
    (one) =>
      one.event === seen.event &&
      one.isRepeated === seen.isRepeated &&
      ((isAsked && !one.isRepeated) ||
        wallDay(one.startsAt) === wallDay(seen.startsAt)),
  )

const isHeldLike = (date: ShownDate) => (one: ShownDate) =>
  one.event === date.event &&
  one.isRepeated === date.isRepeated &&
  (!date.isRepeated || nameOf(one) === nameOf(date))

/** The same date after an edit: held by the same event, or with the same name. */
export function findAfter(
  date: ShownDate,
  before: Screen,
  { calendar: { dates } }: Screen,
): ShownDate | undefined {
  // Its series can leave the family first, when two parts start on the same day.
  const names = [
    keyOfDate(date),
    keyOfDate({
      event: "",
      date: date.date && { event: date.event, day: date.date.day },
    }),
  ]
  return (
    dates.find(isHeldLike(date)) ??
    dates.find(
      (one) =>
        one.date !== null &&
        names.includes(keyOfDate(one)) &&
        // The one of the other part, which was there already.
        !before.calendar.dates.some(isHeldLike(one)),
    )
  )
}

/** Whether these parts of a rule are another repetition, and not only another end. */
function isNewRule(rule: Repeat, change: Partial<Repeat>): boolean {
  const { unit = rule.unit, every = rule.every } = change
  const daysOf = (weekdays: readonly number[] | null | undefined) =>
    toText(weekdays?.toSorted() ?? [weekdayOf(numberOf(rule.from))])
  return (
    unit !== rule.unit ||
    every !== rule.every ||
    (unit === "week" &&
      change.weekdays !== undefined &&
      daysOf(change.weekdays) !== daysOf(rule.weekdays))
  )
}

/**
 * The form with what the open date has now, where the student typed nothing (D03): another
 * device can have changed it while the form was open.
 */
export function formNow(
  { parts }: Screen,
  { form, repeat }: ChangeForm,
  opened: ShownDate,
): ChangeForm["form"] {
  const wallOf = (one: Pick<ShownDate, "startsAt" | "endsAt">) => {
    const start = wallAt(one.startsAt)
    const day = Math.floor(start / DAY)
    return { day, hour: start - day * DAY, length: wallAt(one.endsAt) - start }
  }
  const numbers = ({ startsAt, endsAt }: typeof form.opened) =>
    wallOf({ startsAt: startsAt.getTime(), endsAt: endsAt.getTime() })
  const [old, typed] = [numbers(form.opened), numbers(form.saved)]
  const now = wallOf(opened)
  const part = parts.find(({ record }) => opened.series.includes(record))
  const isStart = part
    ? opened.isRepeated && Boolean(repeat) && isNewRule(part.rule, repeat ?? {})
    : Boolean(repeat)
  // An ordinary event gets the day and the hours of the form, once one of them is typed.
  const isTyped = toText(old) !== toText(typed)
  if (!part && !repeat && isTyped) return form
  const from = isStart && typed.day === old.day ? old.day : now.day
  const timeAt = (one: typeof now) => {
    // Not from the wall: it shows 02:15 twice when the clocks change.
    if (toText(one) === toText(now))
      return {
        startsAt: new Date(opened.startsAt),
        endsAt: new Date(opened.endsAt),
      }
    const { day, hour, length } = one
    const wall = day * DAY + hour
    return {
      startsAt: new Date(instantOf(wall)),
      endsAt: new Date(instantOf(wall + length)),
    }
  }
  return {
    ...form,
    opened: { ...form.opened, ...timeAt({ ...now, day: from }) },
    saved: {
      ...form.saved,
      ...timeAt({
        day: typed.day === old.day ? from : typed.day,
        hour: typed.hour === old.hour ? now.hour : typed.hour,
        length: typed.length === old.length ? now.length : typed.length,
      }),
    },
  }
}

/** The form as it was saved, as a date reads it. */
const readForm = ({
  startsAt,
  endsAt,
  ...texts
}: ChangeForm["form"]["saved"]) =>
  readDate({
    startsAt: startsAt.getTime(),
    endsAt: endsAt.getTime(),
    fields: { ...texts },
  })

/** What the student changed in the form. */
function readTyped({ opened, saved }: ChangeForm["form"]) {
  const [before, after] = [readForm(opened), readForm(saved)]
  const texts = READ.filter(
    (name) =>
      name !== "time" && name !== "exam" && before[name] !== after[name],
  )
  const wallOf = ({ startsAt, endsAt }: typeof opened) => {
    const start = wallAt(startsAt.getTime())
    const day = Math.floor(start / DAY)
    return {
      day,
      start: start - day * DAY,
      length: wallAt(endsAt.getTime()) - start,
    }
  }
  const [old, now] = [wallOf(opened), wallOf(saved)]
  /** Where another date goes that has the time of the series. */
  const move = ({
    startsAt,
    endsAt,
  }: Pick<ShownDate, "startsAt" | "endsAt">) => {
    const start = wallAt(startsAt)
    const day = Math.floor(start / DAY)
    const hour = now.start === old.start ? start - day * DAY : now.start
    const length =
      now.length === old.length ? wallAt(endsAt) - start : now.length
    const wall = (day + now.day - old.day) * DAY + hour
    return { startsAt: instantOf(wall), endsAt: instantOf(wall + length) }
  }
  return { before, after, texts, move, day: dayOf(now.day) }
}

/** What is written on these tasks. */
export const textsOf = (records: Records, tasks: readonly string[]) =>
  tasks
    .map((id) => JSON.stringify(records.get(`task/${id}`)?.fields.text ?? null))
    .toSorted()

const valuesTyped = ({
  texts,
  after,
}: ReturnType<typeof readTyped>): Partial<Values> =>
  Object.fromEntries(texts.map((name) => [name, after[name]]))

/**
 * How the open date reads after the edit: at the time of `formNow`, with the texts that the
 * student changed. Another device can have changed the others since the form opened.
 */
const readAsForm = (
  opened: ShownDate,
  typed: ReturnType<typeof readTyped>,
): Values => ({
  ...readDate(opened),
  ...valuesTyped(typed),
  time: typed.after.time,
})

const say = (date: ShownDate) =>
  `${keyOfDate(date)} (${Object.values(readDate(date)).join(", ")})`

/** Compares what is read, and says what differs. */
function differs(
  now: ShownDate | undefined,
  expected: Partial<Values>,
  what: string,
): string[] {
  if (!now) return [`${what} is gone`]
  const values = readDate(now)
  return READ.flatMap((name) =>
    expected[name] === undefined || expected[name] === values[name]
      ? []
      : [`${what} has ${name} ${values[name]}, not ${expected[name]}`],
  )
}

class Step {
  readonly faults: string[] = []
  readonly #paired = new Set<ShownDate>()
  constructor(
    readonly before: Screen,
    readonly after: Screen,
  ) {}

  /** This date is still there, and reads so. */
  expects(date: ShownDate, values: Partial<Values>, at = this.find(date)) {
    // The dates of a series without an end leave the days that are read here.
    if (!at && date.startsAt > FAR) return
    this.faults.push(
      ...differs(at, { ...readDate(date), ...values }, say(date)),
    )
    if (at) this.#paired.add(at)
    if (at) this.#keepsSeries(date, at)
    this.#keepsTasks(date, at)
  }

  /**
   * A changed date is still of its series, as long as the rule gives its day: a later edit
   * of the series would not reach it, and nothing on the screen says so before.
   */
  #keepsSeries({ event, date, series, ...rest }: ShownDate, at: ShownDate) {
    const { parts } = this.after
    const isOwn = !rest.isRepeated && series.length === 1
    if (!date || !isOwn || at.event !== event || at.isRepeated) return
    const isNew = ({ record }: Part) =>
      !this.before.parts.some((one) => one.record === record)
    const isGiven = parts.some(
      (part) =>
        (series.includes(part.record) || isNew(part)) &&
        hasName(part, date.day),
    )
    // Two parts give it now, and it is of neither.
    const isShared =
      parts.filter(
        (part) => part.family === at.date?.event && hasName(part, at.date.day),
      ).length > 1
    if (isGiven && at.series.length === 0 && !isShared)
      this.faults.push(`${say(at)} is no longer of its series`)
  }

  /** It is the one of another date, which can read the same. */
  isTaken = (date: ShownDate) => this.#paired.has(date)

  find = (date: ShownDate) => findAfter(date, this.before, this.after)

  /** Those of a series show on its first date, which can be another one now. */
  #keepsTasks({ tasks, ...date }: ShownDate, at: ShownDate | undefined) {
    const { calendar, records } = this.after
    for (const task of tasks) {
      const owner = records.get(`task/${task}`)?.fields.owner
      const event = (owner as { personalEvent?: string } | null)?.personalEvent
      // The same event, or another series that has them since: on its first date.
      const wasOn = ownerIn(
        this.before.records.get(`task/${task}`)?.fields ?? {},
      )
      const isSeriesIn = (screen: Screen, one: string | null | undefined) =>
        Boolean(screen.records.get(`personalEvent/${one}`)?.fields.repeat)
      const isOfSeries =
        isSeriesIn(this.after, event) &&
        (event === wasOn || isSeriesIn(this.before, wasOn))
      const holders = calendar.dates.filter((one) => one.tasks.includes(task))
      if (holders.length === 0) this.faults.push(`task ${task} is gone`)
      else if (!isOfSeries && !(at && holders.includes(at)))
        this.faults.push(`task ${task} left ${keyOfDate(date)}`)
    }
  }

  /**
   * A date that becomes an event of its own takes the tasks that it shows (D02). Left on the
   * series, they still show there, until another date is the first one.
   */
  takesTasks(date: ShownDate) {
    // A form that is saved as it was opened writes nothing.
    const isWritten = [...this.after.records].some(
      ([key, one]) => toText(one) !== toText(this.before.records.get(key)),
    )
    if (!isWritten) return
    const now = this.find(date)
    if (!now || now.isRepeated) return
    for (const task of date.tasks) {
      const left = this.after.records.get(`task/${task}`)
      if (left && ownerIn(left.fields) !== now.event)
        this.faults.push(`${say(now)} left task ${task} on its series`)
    }
  }

  /** One tap writes a task once, whichever date shows it. */
  addsTasks(expected: number) {
    const added = [...this.after.records].filter(
      ([key, { kind }]) => kind === "task" && !this.before.records.has(key),
    ).length
    if (added !== expected)
      this.faults.push(`${added} new tasks, not ${expected}`)
  }

  removes(date: ShownDate) {
    for (const task of date.tasks)
      if (this.after.records.has(`task/${task}`))
        this.faults.push(`task ${task} of a deleted date is still there`)
  }

  /** Nothing else shows, but for the dates of a part that showed nothing (D03). */
  endsWith(isExpected: (date: ShownDate) => boolean = () => false) {
    const { silent } = this.before.calendar
    for (const date of this.after.calendar.dates)
      if (
        !this.#paired.has(date) &&
        !silent.includes(date.event) &&
        date.startsAt <= FAR &&
        !isExpected(date)
      )
        this.faults.push(`${say(date)} shows`)
  }
}

/** Every date but those of the answer reads as before. */
function keepOthers(step: Step, scope: readonly ShownDate[]) {
  for (const date of step.before.calendar.dates)
    if (!scope.includes(date)) step.expects(date, {})
}

/** An own date takes a value of the series only where it still had the one from there. */
function followed(
  date: ShownDate,
  part: Part,
  { after, texts, move }: ReturnType<typeof readTyped>,
): Partial<Values> {
  const time = timeOn(part, nameOf(date))
  const given = readDate({ ...time, fields: part.fields })
  const values = readDate(date)
  return Object.fromEntries(
    [...texts, "time" as const]
      .filter((name) => values[name] === given[name])
      .map((name) => [
        name,
        name === "time" ? textOfTime(move(time)) : after[name],
      ]),
  )
}

const isHidden = ({ records }: Screen, date: DateOf) =>
  [...records.values()].some(
    ({ kind, fields }) =>
      kind === "dateMark" &&
      fields.hidden === true &&
      keyOfDate({ event: "", date: fields.date as DateOf }) ===
        keyOfDate({ event: "", date }),
  )

const findPicked = (weekdays: readonly number[] | null, from: Day): Day =>
  [0, 1, 2, 3, 4, 5, 6]
    .map((later) => addDays(from, later))
    .find((day) => weekdays?.includes(weekdayOf(numberOf(day)))) ?? from

/**
 * The day that a new rule counts from: the one of the form, when the others can follow it.
 * A date that was moved alone keeps the day that the series gives it.
 */
function dayCounted(
  opened: ShownDate,
  part: Part | null | undefined,
  weekdays: readonly number[] | null,
  day: Day,
) {
  const given =
    part && opened.date ? timeOn(part, opened.date.day).startsAt : null
  const seriesDay =
    given === null ? null : dayOf(Math.floor(wallAt(given) / DAY))
  const isPicked = weekdays?.includes(weekdayOf(numberOf(day))) ?? true
  const hasOwnTime =
    given !== null && !opened.isRepeated && opened.startsAt !== given
  const isOfSeries = seriesDay !== null && (hasOwnTime || !isPicked)
  return { seriesDay, hasOwnTime, counted: isOfSeries ? seriesDay : day }
}

/**
 * The new rule gives no date: its first one is after its end, or where the next part
 * begins, or each one was deleted alone. The open date is the first one, also when it is an
 * event of its own. Or nothing says its unit.
 */
export function isWithoutDate(
  now: Screen,
  opened: ShownDate,
  edit: PlannedEdit["edit"],
): boolean {
  if (edit.do !== "change" || !edit.repeat) return false
  const { repeat, form } = edit
  const part = now.parts.find(({ record }) => opened.series.includes(record))
  const unit = repeat.unit ?? part?.rule.unit
  if (!unit) return true
  const old = unit === part?.rule.unit ? part.rule : null
  const weekdays =
    unit === "week" ? (repeat.weekdays ?? old?.weekdays ?? null) : null
  const until =
    repeat.until === undefined ? (part?.rule.until ?? null) : repeat.until
  const { counted } = dayCounted(opened, part, weekdays, readTyped(form).day)
  const from = findPicked(weekdays, counted)
  if (until && until < from) return true
  if (!part) return false
  const { family, rule: before } = part
  const every = repeat.every ?? old?.every ?? 1
  const rule = { ...before, from, unit, every, weekdays, until }
  const start = addDays(from, -before.shift)
  return namesOf({ ...part, rule, start }).every((day) => {
    const isOpen = !opened.isRepeated && day === start
    return !isOpen && isHidden(now, { event: family, day })
  })
}

/** The dates of a new rule, or of a new end. */
function checkRule(
  step: Step,
  { opened, part, scope, answer }: Scope,
  { form, repeat }: ChangeForm,
) {
  const typed = readTyped(form)
  const { before, after } = step
  const old = part?.rule
  const change = repeat ?? {}
  const unit = change.unit ?? old?.unit ?? "week"
  const isCounted = unit === (old?.unit ?? unit)
  const weekdays =
    unit === "week"
      ? (change.weekdays ?? (isCounted ? old?.weekdays : null) ?? null)
      : null
  const { seriesDay, hasOwnTime, counted } = dayCounted(
    opened,
    part,
    weekdays,
    typed.day,
  )
  // The weeks count from the first picked day, as the form does with its own.
  const anchor = findPicked(weekdays, counted)
  const rule: Repeat = {
    from: anchor,
    shift: 0,
    every: change.every ?? old?.every ?? 1,
    unit,
    weekdays: weekdays && [...weekdays],
    until: null,
    zone: "Europe/Paris",
  }
  // The end moves with the days, but for one that was typed.
  const ends =
    change.until === undefined
      ? [
          old?.until,
          old?.until &&
            addDays(
              old.until,
              numberOf(anchor) - numberOf(seriesDay ?? anchor),
            ),
        ]
      : [change.until]
  const days = ends.map((end) =>
    end ? numberOf(end) : Number.POSITIVE_INFINITY,
  )
  const [least, most] = [Math.min(...days), Math.max(...days)]
  // Counted backwards too: "all" is offered only when it gives the day of the form.
  const isGiven = (number: number) => {
    const back = (rule.unit === "week" ? 7 : 1) * rule.every * 60
    return gives({ ...rule, from: addDays(anchor, -back) }, number)
  }
  const first = answer === "all" ? Number.NEGATIVE_INFINITY : numberOf(anchor)

  for (const date of scope)
    if (date !== opened && !date.isRepeated) {
      const now = step.find(date)
      const values = part ? followed(date, part, typed) : {}
      const isTimeKept = now && textOfTime(now) === textOfTime(date)
      const { time: _, ...texts } = values
      step.expects(date, isTimeKept ? texts : values, now)
    }
  const { exam: _, ...asForm } = readAsForm(opened, typed)
  const isForm = (date: ShownDate) => differs(date, asForm, "").length === 0
  // The new rule can also give the day where a changed date was moved: that one is it.
  const own = step.find(opened)
  const open = [...(own ? [own] : []), ...after.calendar.dates].find(
    (date) =>
      !step.isTaken(date) &&
      isForm(date) &&
      opened.tasks.every((task) => date.tasks.includes(task)),
  )
  if (open) step.expects(opened, readAsForm(opened, typed), open)
  else step.faults.push(`${say(opened)} does not show as in the form`)

  // A new end alone moves no date.
  const isSameRule =
    old !== undefined &&
    unit === old.unit &&
    rule.every === old.every &&
    JSON.stringify(rule.weekdays) === JSON.stringify(old.weekdays)
  if (isSameRule)
    for (const date of scope) {
      const time = typed.move(date)
      const day = dayIn({ ...date, ...time })
      const values = { ...valuesTyped(typed), time: textOfTime(time) }
      if (date !== opened && date.isRepeated && day <= least)
        step.expects(date, values)
    }
  step.endsWith((date) => {
    const number = dayIn(date)
    const isNew =
      date.isRepeated &&
      isGiven(number) &&
      number >= first &&
      number <= most &&
      scope.length > 0
    if (!isNew) return false
    const like = part
      ? readDate({
          ...typed.move(timeOn(part, nameOf(opened))),
          fields: part.fields,
        })
      : readAsForm(opened, typed)
    const values = valuesTyped(typed)
    const { time: __, ...texts } = { ...like, ...values }
    const wrong = differs(date, texts, say(date))
    const hourOf = (text: string) => text.slice(11, 16)
    if (!hasOwnTime && wallHour(date) !== hourOf(wallText(like.time)))
      wrong.push(`${say(date)} is at another hour`)
    step.faults.push(...wrong)
    return true
  })
  const holder =
    after.parts.find(({ record }) => record === open?.event) ??
    // An event of its own goes with the part that leaves another one of the same day.
    after.parts.find(
      ({ family }) =>
        family !== opened.date?.event && family === open?.date?.event,
    ) ??
    after.parts.find(
      (one) =>
        one.start === opened.date?.day && one.family === opened.date.event,
    ) ??
    after.parts.find(({ record }) => record === part?.record)
  if (!holder) return
  // A part that leaves another one of the same day keeps its last day (D03).
  const end = holder.end ?? (change.until === undefined ? part?.end : null)
  const shown = new Set(
    after.calendar.dates.filter((one) => one.isRepeated).map(dayIn),
  )
  for (
    let number = numberOf(anchor);
    number <= Math.min(least, numberOf("2027-07-31"));
    number += 1
  ) {
    if (!isGiven(number) || shown.has(number)) continue
    const day = dayOf(number - holder.rule.shift)
    if (end && day >= end) break
    const date = { event: holder.family, day }
    const isOwn = after.calendar.dates.some(
      (one) => one.date && keyOfDate(one) === keyOfDate({ event: "", date }),
    )
    // Hidden under the name that it had before the part left.
    const names = [date, { event: part?.family ?? holder.family, day }]
    if (!isOwn && !names.some((one) => isHidden(before, one)))
      step.faults.push(`the new rule misses ${dayOf(number)}`)
  }
}
const wallText = (text: string) => {
  const start = Date.parse(`${text.slice(0, 16)}:00Z`)
  return new Date(wallAt(start)).toISOString()
}
const wallHour = (date: ShownDate) =>
  new Date(wallAt(date.startsAt)).toISOString().slice(11, 16)

type Scope = {
  opened: ShownDate
  part: Part | null
  scope: readonly ShownDate[]
  answer: SeriesAnswer
}

function checkIn(
  step: Step,
  { edit, task }: PlannedEdit,
  { opened, part, scope, answer }: Scope,
) {
  const { after } = step
  if (edit.do === "delete") {
    keepOthers(step, scope)
    for (const date of scope) step.removes(date)
    for (const { record } of step.before.parts)
      if (
        !after.records.has(`personalEvent/${record}`) &&
        record !== part?.record
      )
        step.faults.push(`${record}, a series that was not open, was deleted`)
    return step.endsWith()
  }
  keepOthers(step, scope)
  if (edit.do === "own") {
    const exam = JSON.stringify(edit.exam ?? null)
    const isTyped = edit.exam !== undefined
    step.expects(opened, isTyped ? { exam } : {})
    const now = step.find(opened)
    const count = ({ records }: Screen, date: ShownDate | undefined) =>
      textsOf(records, date?.tasks ?? []).filter(
        (one) => one === JSON.stringify(task),
      ).length
    const added = count(after, now) - count(step.before, opened)
    if (task !== null && added !== 1)
      step.faults.push(`${say(opened)} has ${added} new tasks ${task}`)
    return step.endsWith()
  }
  const typed = readTyped(edit.form)
  if (edit.repeat === null) {
    const asForm = readAsForm(opened, typed)
    const now = after.calendar.dates.filter(
      (date) =>
        !date.isRepeated &&
        (date.event === opened.event || date.date?.day === opened.date?.day) &&
        differs(date, asForm, "").length === 0,
    )
    step.expects(opened, asForm, now[0])
    for (const date of scope)
      if (date !== opened && !date.isRepeated) step.expects(date, {})
    return step.endsWith()
  }
  if (edit.repeat) return checkRule(step, { opened, part, scope, answer }, edit)
  for (const date of scope) {
    if (date === opened) {
      step.expects(date, readAsForm(opened, typed))
      continue
    }
    const values: Partial<Values> = date.isRepeated
      ? {
          ...valuesTyped(typed),
          time: textOfTime(typed.move(date)),
        }
      : part
        ? followed(date, part, typed)
        : {}
    step.expects(date, values)
  }
  step.endsWith()
}

/** What is wrong on the screen after this edit. Nothing for a right one. */
export function checkEdit(
  before: Screen,
  after: Screen,
  edit: PlannedEdit,
): readonly string[] {
  const opened = findOpen(before, edit)
  if (!opened) return ["the open date was not on the screen"]
  const { answer } = edit
  const part =
    before.parts.find(({ record }) => opened.series.includes(record)) ?? null
  const scope = before.calendar.dates.filter(
    (date) =>
      date === opened ||
      (part !== null &&
        answer !== "this" &&
        date.series.includes(part.record) &&
        (answer === "all" || nameOf(date) >= nameOf(opened))),
  )
  const step = new Step(before, after)
  step.addsTasks(edit.task === null ? 0 : 1)
  const change = edit.edit
  const now =
    change.do === "change"
      ? { ...change, form: formNow(before, change, opened) }
      : change
  checkIn(step, { ...edit, edit: now }, { opened, part, scope, answer })
  if (answer === "this" && change.do !== "delete") step.takesTasks(opened)
  return step.faults
}

/**
 * An event leaves its date, and a series still gives that day. Another device can have shown
 * the day since: the account must hear that it is hidden with the time of this edit, also
 * when it was hidden already.
 */
export function checkHidden(
  before: Screen,
  after: Screen,
  edit: PlannedEdit,
  sent: ReadonlySet<string>,
): readonly string[] {
  const opened = findOpen(before, edit)
  if (!opened?.date || opened.isRepeated) return []
  const { date } = opened
  const isLeft = !after.calendar.dates.some(
    (one) => !one.isRepeated && toText(one.date) === toText(date),
  )
  const isGiven = after.parts.some(
    (part) => part.family === date.event && hasName(part, date.day),
  )
  const isSaid = [...after.records].some(
    ([key, { kind, fields }]) =>
      kind === "dateMark" &&
      toText(fields.date) === toText(date) &&
      fields.hidden === true &&
      sent.has(`${key}.hidden`),
  )
  return isLeft && isGiven && !isSaid
    ? [`nothing says now that ${date.day} is hidden`]
    : []
}
