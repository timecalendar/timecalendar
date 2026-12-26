import {
  askAbout,
  dateFormValuesOf,
  datesBetween,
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
  /** When the event starts that a text typed on `seen` is saved to by itself. */
  saved: Date | null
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

const looksOf = ({ event, startsAt, endsAt }: Shown) => {
  const { title, color, location, description, exam } = event
  const texts = [title, color, location, description, exam ?? null]
  return JSON.stringify([startsAt, endsAt, ...texts])
}

/** Whether the series that the student saw shows just that, without this event. */
function isInPlaceOf(now: SeriesContent, one: Shown, saw: Shown): boolean {
  const { id, partOf } = one.event
  const of = partOf as { event: string; day: string } | null | undefined
  if (one.event.repeat || !of) return false
  const before: SeriesContent = {
    ...now,
    events: now.events.filter((event) => event.id !== id),
    marks: now.marks.filter(
      ({ date }) => date.event !== of.event || date.day !== of.day,
    ),
  }
  return datesOf(before).some(
    (date) =>
      date.event.id === saw.event.id &&
      Boolean(date.event.repeat) &&
      looksOf(date) === looksOf(one),
  )
}

/** All that a screen can show of what the student saw, or nothing. */
function rightDates(
  { isSameDay }: Student,
  now: SeriesContent,
  all: Shown[],
  saw: Shown,
): Shown[] {
  const isThatDay = (one: Shown) => isSameDay(one.startsAt, saw.startsAt)
  const itself = all.filter(({ event }) => event.id === saw.event.id)
  if (!saw.event.repeat) {
    const once = itself.filter(({ event }) => !event.repeat)
    if (once.length > 0) return once
  }
  const given = itself.filter((one) => one.event.repeat && isThatDay(one))
  // A day of 25 hours can have two dates of a daily series: the same moment comes first.
  const same = [
    ...given.filter((one) => isAt(one, saw.startsAt)),
    ...all.filter(
      (one) => isAt(one, saw.startsAt) && isInPlaceOf(now, one, saw),
    ),
  ]
  if (same.length > 0) return same
  if (given.length > 0) return given
  return all.filter((one) => isThatDay(one) && isInPlaceOf(now, one, saw))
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
      form: { opened, saved },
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
    const form = { opened, saved: opened }
    return { edit: { do: "change", form, repeat: { ...start, until } }, answer }
  }
  // Often to the day that is open, where it must not be taken for the open date.
  const hours = random.isTrue(0.3)
    ? (target.getTime() - opened.startsAt.getTime()) / HOUR_MS - random.upTo(2)
    : random.pick(HOURS)
  const title = random.pick(["Handball", "Swimming", opened.title])
  const saved = { ...movedBy(hours), title }
  return { edit: { do: "change", form: { opened, saved } }, answer }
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
}

/** An edit through the question, as both apps make it. Null when it cannot be written. */
function editDate(
  random: Random,
  student: Student,
  content: SeriesContent,
  picked: Picked | null,
): Made | null {
  if (!picked) return null
  const { date } = picked
  const { edit, answer: wished } = pickKind(random, student, picked)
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
  return {
    plan,
    after,
    seen:
      plan.event === null
        ? null
        : shownAfter(after, plan.event, { day: date.day, edit }, clock),
    savedAt: edit.do === "change" ? edit.form.saved.startsAt : request.shownAt,
    title: `${what} on ${keyOf({ ...date, event: date.event.id })}, ${answer}`,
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
  /** Of this device: its details go back to what they showed. */
  own?: Pick<Screen, "seen" | "saw">
}

const newCount = () => ({
  /** Dates that were found, and those that were gone. */
  found: 0,
  gone: 0,
  /** Found again after an edit of this device, and after its undo. */
  own: 0,
  undone: 0,
  /** Found at other hours, and in an event of its own that took its place. */
  later: 0,
  copied: 0,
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
  const undos: Undo[] = []
  const screens = [details, form]

  function editElsewhere() {
    const screen = random.pick(screens).seen
    const first = editDate(random, student, now, pickDate(random, now, screen))
    if (!first) return
    story.push(`elsewhere: ${first.title}`)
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
    story.push(own ? "undo of the student" : "undo elsewhere")
    now = receiveBoth(now, [[], writes])
    if (!own || details.isGone) return
    Object.assign(details, own, { isAway: true })
    count.undone += 1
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
    now = one.after
    undos.push({ writes: one.plan.undo, own: { seen, saw } })
    const mine = datesOf(now).filter(({ event }) => event.id === one.plan.event)
    // A series has one 02:30 on the day of 25 hours, and an event that shows once has two.
    const left =
      mine.find((each) => isAt(each, one.savedAt)) ??
      mine.find((each) => student.isSameDay(each.startsAt, one.savedAt))
    if (!left) throw new Error(`${seed}: the edit left nothing on screen`)
    Object.assign(details, { seen: one.seen, saw: left, isAway: true })
    count.own += 1
  }

  /** What each screen shows of what arrived. */
  async function look(): Promise<string | null> {
    const all = datesOf(now)
    for (const screen of screens) {
      if (screen.isGone) continue
      const { saw, isAway, name } = screen
      const found = await findDate(now, screen.seen, isAway)
      const right = rightDates(student, now, all, saw).filter(
        (one) => !isAway || isAt(one, saw.startsAt),
      )
      const isDecoy = (one: Shown) =>
        !right.includes(one) && student.isSameDay(one.startsAt, saw.startsAt)
      if (all.some(isDecoy)) count.decoys += 1
      const faultOf = (what: string) =>
        [...story, `${name}: ${what}`].join("\n  ")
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
      const saysWhat = `${keyOf(found)} for ${keyOf({ ...saw, event: saw.event.id })}`
      if (!one) return faultOf(`shows ${saysWhat}`)
      const isOnDay = student.isSameDay(one.startsAt, saw.startsAt)
      if ((found.saved !== null) !== isOnDay)
        return faultOf(`${isOnDay ? "refuses" : "saves"} a text on ${saysWhat}`)
      if (found.saved && !isAt(one, found.saved))
        return faultOf(`saves a text at another moment than ${saysWhat}`)
      count.found += 1
      if (!isOnDay) count.kept += 1
      if (one.event.id !== saw.event.id) count.copied += 1
      else if (one.event.repeat && !isAt(one, saw.startsAt)) count.later += 1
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
    const fault = await look()
    if (fault) return `${seed}: ${fault}`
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
