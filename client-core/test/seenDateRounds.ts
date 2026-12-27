import {
  askAbout,
  dateFormValuesOf,
  datesBetween,
  type DateMove,
  isMovedBy,
  planAnswer,
  type SeenDate,
  seenOf,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  type SeriesEvent,
  type SeriesPlan,
  type SeriesWrite,
  shownAfter,
  shownAfterUndo,
  type ShownDate,
} from "../src/events"
import { BASKETS, NOW, type Student, studentIn } from "./basketDates"
import { clock, createIds, receiveAll, receiveBoth } from "./seriesEdits"
import { createRandom, type Random } from "./sync/simulator/script"

// A date is open, and random edits arrive, often several in one go: other devices cut its
// series, stop it, make it longer, take that back. The judge copies what the student saw,
// and asks nothing to the function under test. What an app shows then is that event, or
// what the student's own edit left, or nothing.

/** What an app under test finds, and what it keeps of it. */
export type Found = {
  event: string
  startsAt: Date
  seen: SeenDate
  /** The event that holds a text typed on `seen` once it is saved by itself. */
  saved: { event: string; title: string; startsAt: Date } | null
}

/** What was missing, or what an edit of this device named, is only taken as it was. */
export type FindDate = (
  content: SeriesContent,
  seen: SeenDate,
  isAway: boolean,
) => Found | null | Promise<Found | null>

/** The dates that the edits move stay in it. */
const RANGE = { from: new Date("2026-08-01"), to: new Date("2027-03-31") }
const HOUR_MS = 60 * 60 * 1000
const WEEK = 7 * 24
const [BASKET] = BASKETS.events as [SeriesEvent]

const ZONES = ["Europe/Paris", "UTC", "America/New_York", "Pacific/Auckland"]
/** Most of them near midnight, or near the hour that Paris has twice. */
const STARTS = [
  "2026-10-08T16:30:00Z",
  "2026-10-22T22:15:00Z",
  "2026-10-23T21:45:00Z",
  "2026-10-24T22:30:00Z",
  "2026-10-25T00:30:00Z",
]
const HOURS = [0, 0, 1, -1, 5, -5, 24, -24, 48, WEEK, -WEEK, 3 - WEEK]
const ANSWERS: readonly SeriesAnswer[] = [
  "this",
  "following",
  "following",
  "all",
]

const formats = new Map(
  ZONES.map((timeZone) => [
    timeZone,
    new Intl.DateTimeFormat("sv-SE", { timeZone }),
  ]),
)
const dayIn = (zone: string, instant: Date) =>
  formats.get(zone)!.format(instant)
const datesOf = (content: SeriesContent) => datesBetween(content, RANGE, clock)
const move = (time: Date, hours: number) =>
  new Date(time.getTime() + hours * HOUR_MS)

// The judge.

type Shown = ShownDate<SeriesEvent>
type Edit = { plan: SeriesPlan }

const keyOf = ({ event, startsAt }: Pick<Found, "event" | "startsAt">) =>
  `${event} ${startsAt.toISOString()}`

const isAt = (one: Shown, startsAt: Date) =>
  one.startsAt.getTime() === startsAt.getTime()

const isSeenAt = (one: Shown, other: Shown) =>
  one.event.id === other.event.id && isAt(one, other.startsAt)

/**
 * Whether a text for this date is on the right event: the one that shows once, or a new
 * one that shows just the same.
 */
function isHeldBy(
  { events }: SeriesContent,
  { event, startsAt }: Shown,
  saved: NonNullable<Found["saved"]>,
): boolean {
  const isIt = event.repeat
    ? events.every(({ id }) => id !== saved.event) &&
      event.title === saved.title
    : event.id === saved.event
  return isIt && saved.startsAt.getTime() === startsAt.getTime()
}

/** The series that give a date: none for an ordinary event, two for a date of both. */
function seriesOf(content: SeriesContent, { event }: Shown): string[] {
  if (event.repeat) return [event.id]
  const of = event.partOf as { event: string; day: string } | null | undefined
  if (!of) return []
  // Every date of the rules alone, the hidden ones too.
  const parts = content.events.filter(
    (one) => one.repeat && familyOf(one) === of.event,
  )
  const given = datesOf({ events: parts, marks: [], tasks: [] })
  return given.flatMap((one) => (one.day === of.day ? [one.event.id] : []))
}
const familyOf = ({ id, partOf }: SeriesEvent) =>
  (partOf as { event: string } | null | undefined)?.event ?? id

const lineOf = ({ event, startsAt, endsAt }: Shown) => {
  const { id, title, color, location, description } = event
  const texts = [title, color, location, description]
  return JSON.stringify([id, startsAt, endsAt, ...texts])
}

/**
 * What an edit of this date changed and had to leave: another series, or an event that is
 * a date of none or of two.
 */
function lostOf(before: SeriesContent, date: Shown, after: SeriesContent) {
  const [owner, other] = seriesOf(before, date)
  const left = new Set(datesOf(after).map(lineOf))
  return datesOf(before).find((one) => {
    const [series, another] = seriesOf(before, one)
    const isOfSame = !other && !another && owner && series === owner
    const isIt = one.event.id === date.event.id
    return !isIt && !isOfSame && !left.has(lineOf(one))
  })
}

/** All that a screen can show of what the student saw, or nothing. */
function rightDates({ isSameDay }: Student, all: Shown[], saw: Shown): Shown[] {
  const isThatDay = (one: Shown) => isSameDay(one.startsAt, saw.startsAt)
  const itself = all.filter(({ event }) => event.id === saw.event.id)
  if (!saw.event.repeat) {
    const once = itself.filter(({ event }) => !event.repeat)
    if (once.length > 0) return once
  }
  const given = itself.filter((one) => one.event.repeat && isThatDay(one))
  // A day of 25 hours can have two dates of a daily series: the same moment comes first.
  const same = given.filter((one) => isAt(one, saw.startsAt))
  return same.length > 0 ? same : given
}

// The edits.

function pickKind(
  random: Random,
  student: Student,
  { date, dates, target, aim }: Picked,
): { edit: SeriesEdit; answer: SeriesAnswer } {
  const answer = random.pick(ANSWERS)
  const kind = aim ? AIMS[aim] : random.upTo(10)
  if (kind === 0) return { edit: { do: "own" }, answer }
  if (kind <= 2) return { edit: { do: "delete" }, answer }
  const opened = dateFormValuesOf(date)
  const movedBy = (hours: number) => ({
    ...opened,
    startsAt: move(opened.startsAt, hours),
    endsAt: move(opened.endsAt, hours),
  })
  if (kind <= 4) {
    // "Never", most of the time with the same hours.
    const saved = random.isTrue(0.7) ? opened : movedBy(random.pick(HOURS))
    const edit: SeriesEdit = {
      do: "change",
      form: { opened, saved, zone: student.zone },
      repeat: null,
    }
    return { edit, answer: "following" }
  }
  if (kind <= 6) {
    // Shorter or longer. An event that shows once starts to repeat.
    const until = random.isTrue(0.6)
      ? "2026-12-17"
      : student.dayOf(random.pick(dates).startsAt)
    const zone = random.pick(ZONES)
    const start = date.event.repeat
      ? {}
      : { every: 1, unit: random.pick(["day", "week"] as const), zone }
    const form = { opened, saved: opened, zone: student.zone }
    return { edit: { do: "change", form, repeat: { ...start, until } }, answer }
  }
  // Often to the day that is open, where it must not be taken for the open date.
  const hours = random.isTrue(0.3)
    ? (target.getTime() - opened.startsAt.getTime()) / HOUR_MS - random.upTo(2)
    : random.pick(HOURS)
  const title = random.pick(["Handball", "Swimming", opened.title])
  const saved = { ...movedBy(hours), title }
  return {
    edit: { do: "change", form: { opened, saved, zone: student.zone } },
    answer,
  }
}

type Picked = {
  date: ShownDate<SeriesEvent>
  dates: ShownDate<SeriesEvent>[]
  /** When the open date shows. */
  target: Date
  /** What to do there. Anything when it is not said. */
  aim?: keyof typeof AIMS
}

const AIMS = { stop: 3, rule: 5 }

/** Any date, or the first one of an event: a series is stopped there, or goes on. */
function pickDate(
  random: Random,
  content: SeriesContent,
  { event: open, name, shownAt: target }: SeenDate,
): Picked | null {
  const dates = datesOf(content)
  if (dates.length === 0) return null
  const firstOf = (event: string) => dates.find((one) => one.event.id === event)
  // The part of the open date is stopped before it, and the first series goes on over it.
  const aim = random.pick(["stop", "rule"] as const)
  const aimed = firstOf(aim === "stop" ? open : (name?.event ?? open))
  if (aimed && random.isTrue(0.4)) return { date: aimed, dates, target, aim }
  const date = random.pick(dates)
  return { date, dates, target }
}

let made = 0
const newIds = () => ({ ...createIds(), newId: () => `made ${(made += 1)}` })

type Made = Edit & {
  after: SeriesContent
  seen: SeenDate | null
  /** The hour of the form, where the date is once it is saved. */
  savedAt: Date
  title: string
  /** An answer for several dates that changed another series than the one of the date. */
  fault: string | null
}

/** Another title, for this answer. */
function renameOne(
  student: Student,
  content: SeriesContent,
  date: Shown,
  answer: SeriesAnswer,
  title: string,
) {
  const opened = dateFormValuesOf(date)
  const form = { opened, saved: { ...opened, title }, zone: student.zone }
  const made = writeEdit(student, content, date, {
    edit: { do: "change", form },
    answer,
  })
  return made?.title.endsWith(answer) ? made : null
}

const editDate = (
  random: Random,
  student: Student,
  content: SeriesContent,
  picked: Picked | null,
): Made | null =>
  picked &&
  writeEdit(student, content, picked.date, pickKind(random, student, picked))

/** An edit through the question, as both apps make it. Null when it cannot be written. */
function writeEdit(
  student: Student,
  content: SeriesContent,
  date: Shown,
  { edit, answer: wished }: { edit: SeriesEdit; answer: SeriesAnswer },
): Made | null {
  const request = { ...seenOf(date), edit }
  const asked = askAbout(content, request, student, NOW)
  if (!asked) return null
  const { question } = asked
  const answers =
    question.ask === "choose"
      ? question.answers.map(({ answer }) => answer)
      : [question.answer]
  const answer = answers.find((one) => one === wished) ?? answers[0]!
  const given = { asked, answer, ids: newIds() }
  const planned = planAnswer(content, request, given, student)
  if (!planned) return null
  const { plan } = planned
  const after = receiveAll(content, plan.writes)
  const what =
    edit.do === "change" && edit.repeat !== undefined
      ? `repeat ${JSON.stringify(edit.repeat)}`
      : edit.do
  const lost = lostOf(content, date, after)
  const title = `${what} on ${keyOf({ ...date, event: date.event.id })}, ${answer}`
  return {
    plan,
    after,
    seen: shownAfter(after, plan, clock),
    savedAt: edit.do === "change" ? edit.form.saved.startsAt : request.shownAt,
    title,
    fault: lost ? `${title} changed also ${lineOf(lost)}` : null,
  }
}

/** The event starts to repeat, on its day or on another one, on any clock. */
function repeatFrom(random: Random, event: SeriesEvent): SeriesEvent {
  const zone = random.pick(ZONES)
  const later = random.pick([0, 0, 0, -WEEK, -24, 24])
  const { startsAt, endsAt } = event.time
  const time = { startsAt: move(startsAt, later), endsAt: move(endsAt, later) }
  return {
    ...event,
    time,
    repeat: {
      from: dayIn(zone, time.startsAt),
      shift: 0,
      every: 1,
      unit: random.pick(["day", "week", "week"]),
      weekdays: null,
      until: "2026-11-20",
      zone,
    },
  }
}

/** Two devices cut the series on the same day, and one changes a date of its part. */
function cutTwice(random: Random, student: Student, now: SeriesContent) {
  const parts = datesOf(now).filter(({ event, day }) => event.repeat && day)
  if (parts.length === 0) return null
  const date = random.pick(parts)
  const cut = (title: string) =>
    renameOne(student, now, date, "following", title)
  const [one, other] = [cut("Handball"), cut("Swimming")]
  if (!one || !other) return null
  const later = datesOf(one.after).filter(
    ({ event }) => event.id === one.plan.event,
  )
  if (later.length < 2) return null
  const picked = random.pick(later.slice(1))
  const own = renameOne(student, one.after, picked, "this", "Match")
  if (!own) return null
  const writes = [...one.plan.writes, ...own.plan.writes]
  return {
    now: receiveBoth(now, [writes, other.plan.writes]),
    title: `two parts: ${one.title}, ${own.title}`,
  }
}

/** Another date to open, one of the same day when there is one. */
function pickOther(
  random: Random,
  { isSameDay }: Student,
  content: SeriesContent,
  saw: Shown,
) {
  const all = datesOf(content)
  const near = all.filter(
    (one) => isSameDay(one.startsAt, saw.startsAt) && !isSeenAt(one, saw),
  )
  const some = near.length > 0 ? near : all
  return some.length > 0 ? random.pick(some) : null
}

/** What is wrong in what an app found, when anything is. */
function faultIn(
  found: Found,
  { isSameDay }: Student,
  now: SeriesContent,
  { saw, one }: { saw: Shown; one: Shown | undefined },
): string | null {
  const what = `${keyOf(found)} for ${keyOf({ ...saw, event: saw.event.id })}`
  if (!one) return `shows ${what}`
  const isOnDay = isSameDay(one.startsAt, saw.startsAt)
  const { saved } = found
  if ((saved !== null) !== isOnDay)
    return `${isOnDay ? "refuses" : "saves"} a text on ${what}`
  return saved && !isHeldBy(now, one, saved)
    ? `saves a text on ${keyOf(saved)} ${saved.title} for ${what}`
    : null
}

/** A screen keeps `seen`, and the judge what the student saw. */
type Screen = {
  name: string
  seen: SeenDate
  saw: Shown
  /** Missing at the last look, or named by an edit of this device. */
  isAway: boolean
  isGone: boolean
}
type Undo = {
  writes: SeriesWrite[]
  /** Of this device: from where the edit left the date to where it was. */
  own?: { event: string; before: SeenDate; after: Pick<Screen, "seen" | "saw"> }
}

const newCount = () => ({
  /** Dates that were found, and those that were gone. */
  found: 0,
  gone: 0,
  /** Found again after an edit of this device, and after its undo. */
  own: 0,
  undone: 0,
  /** Found at other hours. */
  later: 0,
  /** Edits while two series give a changed date: of that date, or of a series. */
  shared: 0,
  /** What was on another date than the one that the student edited, or took back. */
  apart: 0,
  /** Edits that left the other series, and the events that show once, as they were. */
  edits: 0,
  /** An event that shows once was on another day: a text is not saved there by itself. */
  kept: 0,
  /** Rounds where another date stood on the day of the screen. */
  decoys: 0,
  /** Gone although what the student saw is still there: the price of the rule. */
  closed: 0,
})
type Count = ReturnType<typeof newCount>

/** What is wrong in this round, if anything is. */
async function playRound(
  seed: number,
  student: Student,
  findDate: FindDate,
  count: Count,
): Promise<string | null> {
  const random = createRandom(seed)
  const startsAt = new Date(random.pick(STARTS))
  const event = { ...BASKET, time: { startsAt, endsAt: move(startsAt, 1) } }
  const isOnce = random.isTrue(0.3)
  const story: string[] = []
  let now: SeriesContent = {
    ...BASKETS,
    events: [isOnce ? { ...event, repeat: null } : repeatFrom(random, event)],
  }
  // Often a series that was cut before the date is opened.
  for (let left = random.upTo(3); left > 0 && !isOnce; left -= 1) {
    if (datesOf(now).length === 0) return null
    const any = seenOf(random.pick(datesOf(now)))
    const one = editDate(random, student, now, pickDate(random, now, any))
    if (!one) continue
    now = one.after
    story.push(`before: ${one.title}`)
  }
  const dates = datesOf(now)
  if (dates.length === 0) return null
  const date = random.pick(dates)
  story.push(`open ${keyOf({ ...date, event: date.event.id })}`)
  const opened = { seen: seenOf(date), saw: date, isAway: false, isGone: false }
  // The student edits the date of the details. A form stays open under those of others.
  const details: Screen = { ...opened, name: "the details" }
  const form: Screen = { ...opened, name: "the form" }
  // A text that was typed on a date, often another one of the same day.
  const text: Screen = { ...opened, name: "the text" }
  const undos: Undo[] = []
  const screens = [details, form, text]
  let fault: string | null = null

  function openOther(screen: Screen) {
    const other = pickOther(random, student, now, screen.saw)
    if (!other) return
    const seen = seenOf(other)
    Object.assign(screen, { seen, saw: other, isAway: false, isGone: false })
    story.push(`${screen.name} on ${keyOf({ ...other, event: seen.event })}`)
  }

  /** The rows changed, and each screen hears where this device put the date. */
  function tell(move: DateMove, from: Shown, to: Shown | null) {
    for (const screen of [details, text]) {
      if (screen.isGone) continue
      const isIt = isSeenAt(screen.saw, from)
      if (isMovedBy(screen.seen, move)) {
        if (move.to) Object.assign(screen, { seen: move.to, isAway: true })
        else screen.isGone = true
      }
      if (isIt && to) screen.saw = to
      if (!isIt) count.apart += 1
    }
  }

  function keep(one: Made) {
    fault ??= one.fault
    count.edits += 1
  }

  function editElsewhere() {
    const twice = random.isTrue(0.1) ? cutTwice(random, student, now) : null
    if (twice) {
      now = twice.now
      story.push(twice.title)
    }
    const shared = datesOf(now).filter((one) => seriesOf(now, one).length > 1)
    if (shared.length > 0) count.shared += 1
    const screen = random.pick(screens).seen
    const picked =
      shared.length > 0 && random.isTrue(0.3)
        ? { date: shared[0]!, dates: datesOf(now), target: screen.shownAt }
        : pickDate(random, now, screen)
    const first = editDate(random, student, now, picked)
    if (!first) return
    story.push(`elsewhere: ${first.title}`)
    keep(first)
    // Another device can edit the same dates without knowing.
    const other = random.isTrue(0.3)
      ? editDate(random, student, now, pickDate(random, now, screen))
      : null
    if (other) story.push(`and without knowing: ${other.title}`)
    undos.push({ writes: first.plan.undo })
    now = other
      ? receiveBoth(now, [first.plan.writes, other.plan.writes])
      : first.after
  }

  function undoLast() {
    const undo = undos.pop()
    if (!undo) return
    const { writes, own } = undo
    // The details can be on another date before "Annuler".
    if (own && random.isTrue(0.3)) openOther(details)
    story.push(own ? "undo of the student" : "undo elsewhere")
    now = receiveBoth(now, [[], writes])
    if (!own) return
    const { event, before, after } = own
    const at = datesOf(now).filter((one) => isAt(one, before.shownAt))
    const saw =
      at.find((one) => one.event.id === before.event) ??
      at.find((one) => one.event.id === event)
    const to = shownAfterUndo(now, before, event, student)
    if (Boolean(saw) !== Boolean(to) || (saw && to?.event !== saw.event.id))
      fault ??= `the undo gives ${to?.event} for ${saw?.event.id}`
    tell({ from: after.seen, to }, after.saw, saw ?? null)
    if (saw) count.undone += 1
  }

  /** The student edits the date of the details, and the plan names what they show then. */
  function editHere() {
    const { seen, saw, isAway, isGone } = details
    const shown = datesOf(now).find(
      (one) => one.event.id === saw.event.id && isAt(one, saw.startsAt),
    )
    if (!shown || isAway || isGone) return
    const picked = { date: shown, dates: datesOf(now), target: shown.startsAt }
    const one = editDate(random, student, now, picked)
    if (!one?.seen) return
    story.push(`the student: ${one.title}`)
    keep(one)
    now = one.after
    const mine = datesOf(now).filter(({ event }) => event.id === one.plan.event)
    // A series has one 02:30 on the day of 25 hours, and an event that shows once has two.
    const left =
      mine.find((each) => isAt(each, one.savedAt)) ??
      mine.find((each) => student.isSameDay(each.startsAt, one.savedAt))
    if (!left) throw new Error(`${seed}: the edit left nothing on screen`)
    const own = {
      event: one.plan.event!,
      before: seen,
      after: { seen: one.seen, saw: left },
    }
    undos.push({ writes: one.plan.undo, own })
    tell({ from: seen, to: one.seen }, saw, left)
    count.own += 1
  }

  /** What each screen shows of what arrived. */
  async function look(): Promise<string | null> {
    if (fault) return [...story, fault].join("\n  ")
    const all = datesOf(now)
    for (const screen of screens) {
      if (screen.isGone) continue
      const { saw, isAway, name } = screen
      const found = await findDate(now, screen.seen, isAway)
      const right = rightDates(student, all, saw).filter(
        (one) => !isAway || isAt(one, saw.startsAt),
      )
      const isDecoy = (one: Shown) =>
        !right.includes(one) && student.isSameDay(one.startsAt, saw.startsAt)
      if (all.some(isDecoy)) count.decoys += 1
      if (!found) {
        count.gone += 1
        if (right.length > 0) count.closed += 1
        // It can come back for half a second, and then it is gone for good.
        screen.isAway = true
        screen.isGone = random.isTrue(0.6)
        story.push(`${name}: ${screen.isGone ? "closed" : "missing"}`)
        continue
      }
      const one = right.find(
        (each) => each.event.id === found.event && isAt(each, found.startsAt),
      )
      const wrong = faultIn(found, student, now, { saw, one })
      if (wrong || !one) return [...story, `${name}: ${wrong}`].join("\n  ")
      count.found += 1
      if (!student.isSameDay(one.startsAt, saw.startsAt)) count.kept += 1
      if (one.event.repeat && !isAt(one, saw.startsAt)) count.later += 1
      Object.assign(screen, { seen: found.seen, saw: one, isAway: false })
      story.push(`${name}: ${keyOf(found)}`)
    }
    return null
  }

  for (let step = 1; step <= 3; step += 1) {
    // What was made elsewhere arrives in one go.
    for (let left = random.upTo(5); left > 0; left -= 1)
      if (random.isTrue(0.25)) undoLast()
      else editElsewhere()
    const early = await look()
    if (early) return `${seed}: ${early}`
    if (random.isTrue(0.3)) openOther(random.isTrue() ? text : details)
    if (random.isTrue(0.4)) {
      editHere()
      // A sync can arrive before the screen is drawn again.
      if (random.isTrue(0.5)) editElsewhere()
      const late = await look()
      if (late) return `${seed}: ${late}`
    }
  }
  return null
}

/** What is wrong in these rounds, each with all that happened in it. */
export async function playRounds(
  {
    first = 1,
    rounds,
    zone = "Europe/Paris",
  }: {
    first?: number
    rounds: number
    /** The one of the student. */
    zone?: string
  },
  findDate: FindDate,
) {
  const student = studentIn(zone)
  const count = newCount()
  const faults: string[] = []
  for (let seed = first; seed < first + rounds; seed += 1) {
    const fault = await playRound(seed, student, findDate, count)
    if (fault) faults.push(fault)
  }
  return { faults, count }
}
