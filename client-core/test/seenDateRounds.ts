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
import { BASKETS, NOW, STUDENT } from "./basketDates"
import { clock, createIds, receiveAll, receiveBoth } from "./seriesEdits"
import { createRandom, type Random } from "./sync/simulator/script"

// A date is open, and random edits arrive, often several in one go: other devices cut its
// series, stop it, make it longer, take that back. The judge follows the name of that date
// through the edits, from what is stored alone, and asks nothing to the function under
// test. What an app shows then has that name, or comes from the student's own edit, or is
// nothing.

/** What an app under test finds, and what it keeps of it. */
export type Found = { event: string; startsAt: Date; seen: SeenDate }

/** The date of the screen once this content was received. Null when it is gone. */
export type FindDate = (
  content: SeriesContent,
  seen: SeenDate,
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
const dayAfter = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 24 * HOUR_MS)
    .toISOString()
    .slice(0, 10)

const datesOf = (content: SeriesContent) => datesBetween(content, RANGE, clock)
const move = (time: Date, hours: number) =>
  new Date(time.getTime() + hours * HOUR_MS)

// The judge.

/** "basket 2026-10-29" for the date of a series, "#basket" for an event that has no name. */
type Name = string
type Stored = { event: string; day: string }
type Rule = { from: string; shift: number; zone: string }

const nameOf = ({ event, day }: Stored): Name => `${event} ${day}`
const isId = (name: Name) => name.startsWith("#")

/** The name of what an event shows at this moment, from its record alone. */
function storedName(event: SeriesEvent, startsAt: Date): Name {
  const partOf = event.partOf as Stored | null
  if (!event.repeat) return partOf ? nameOf(partOf) : `#${event.id}`
  const { zone, shift } = event.repeat as Rule
  const day = dayAfter(dayIn(zone, startsAt), -shift)
  return nameOf({ event: partOf?.event ?? event.id, day })
}

type Names = ReadonlySet<Name>
type Edit = {
  /** The name that the edited date had. */
  name: Name
  plan: SeriesPlan
  isStop: boolean
  wasAlone: boolean
}

const eventOf = ({ events }: SeriesContent, name: Name) =>
  events.find(({ id }) => `#${id}` === name)

/** The student saw it alone: once it repeats, it is the first date of its rule. */
function firstName(event: SeriesEvent): Name {
  const { from, shift } = event.repeat as Rule
  const first = { event: event.id, day: dayAfter(from, -shift) }
  return nameOf((event.partOf as Stored | null) ?? first)
}

/** The names of the date once this edit was made, and what it wrote arrived. */
function namesAfter(names: Names, after: SeriesContent, edit?: Edit): Names {
  const next = [...names].flatMap((name): Name[] => {
    if (isId(name)) {
      const event = eventOf(after, name)
      if (!event) return []
      return [event.repeat ? firstName(event) : name]
    }
    const own = edit?.name === name && eventOf(after, `#${edit.plan.event}`)
    if (!own) return [name]
    // An event that showed alone can start a series of its own.
    if (own.repeat) return edit.wasAlone ? [name, firstName(own)] : [name]
    // "Never" on the first date of a series leaves the id alone.
    return edit.isStop && !own.partOf ? [name, `#${own.id}`] : [name]
  })
  return new Set(next)
}

const keyOf = ({ event, startsAt }: Pick<Found, "event" | "startsAt">) =>
  `${event} ${startsAt.toISOString()}`

/** A date that the screen shows as an ordinary event also has its id for a name. */
const namesOf = (event: SeriesEvent, startsAt: Date, { open }: SeenDate) => [
  storedName(event, startsAt),
  ...(open.day === null ? [`#${event.id}`] : []),
]

const isOneOf = (names: Names, event: SeriesEvent, startsAt: Date) =>
  names.has(storedName(event, startsAt)) ||
  (!event.repeat && names.has(`#${event.id}`))

// The edits.

function pickKind(
  random: Random,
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
      : STUDENT_DAYS.format(random.pick(dates).startsAt)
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

const STUDENT_DAYS = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Paris",
})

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
  { open, family, shownAt: target }: SeenDate,
): Picked | null {
  const dates = datesOf(content)
  if (dates.length === 0) return null
  const firstOf = (event: string) => dates.find((one) => one.event.id === event)
  // The part of the open date is stopped before it, and the first series goes on over it.
  const aim = random.pick(["stop", "rule"] as const)
  const aimed = firstOf(aim === "stop" ? open.event : family)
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
  content: SeriesContent,
  picked: Picked | null,
): Made | null {
  if (!picked) return null
  const { date } = picked
  const { edit, answer: wished } = pickKind(random, picked)
  const request = { ...seenOf(date), edit }
  const asked = askAbout(content, request, STUDENT, NOW)
  if (!asked) return null
  const { question } = asked
  const answers =
    question.ask === "choose"
      ? question.answers.map(({ answer }) => answer)
      : [question.answer]
  const answer = answers.find((one) => one === wished) ?? answers[0]!
  const given = { asked, answer, ids: newIds() }
  const planned = planAnswer(content, request, given, STUDENT)
  if (!planned) return null
  const { plan } = planned
  const after = receiveAll(content, plan.writes)
  const what =
    edit.do === "change" && edit.repeat !== undefined
      ? `repeat ${JSON.stringify(edit.repeat)}`
      : edit.do
  return {
    name: storedName(date.event, date.startsAt),
    plan,
    isStop: edit.do === "change" && edit.repeat === null,
    wasAlone: !date.event.repeat,
    after,
    seen: plan.event ? shownAfter(after, plan.event, request, clock) : null,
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

/** What a screen holds: the date that it shows, and every name that this date can have. */
type Screen = { seen: SeenDate; names: Names }
type Undo = {
  writes: SeriesWrite[]
  /** The names that each screen had before the edit. */
  before: { screen: Screen; names: Names }[]
  /** Of this device: its screen goes back to the date that it had. */
  own?: SeenDate
}

const newCount = () => ({
  /** Dates that were found, and those that were gone. */
  found: 0,
  gone: 0,
  /** Found again after an edit of this device, and after its undo. */
  own: 0,
  undone: 0,
  /** "Never" elsewhere on the open date itself, which shows alone since. */
  stopped: 0,
  /** Rounds where another date of the family stood on the day of the screen. */
  decoys: 0,
  /** Gone while a date of that name shows. */
  closed: 0,
})
type Count = ReturnType<typeof newCount>

/** What is wrong in this round, if anything is. */
async function playRound(
  seed: number,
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
    const one = editDate(random, now, pickDate(random, now, any))
    if (!one) continue
    now = one.after
    story.push(`before: ${one.title}`)
  }
  const dates = datesOf(now)
  if (dates.length === 0) return null
  const date = random.pick(dates)
  story.push(`open ${keyOf({ ...date, event: date.event.id })}`)
  const seen = seenOf(date)
  const names = new Set(namesOf(date.event, date.startsAt, seen))
  // The details follow the date. A form, or a pick, keeps the one that it was opened on.
  const details: Screen = { seen, names }
  const form: Screen = { seen, names }
  const undos: Undo[] = []
  const screens = [details, form]

  const deliver = (after: SeriesContent, edits: (Edit | undefined)[]) => {
    for (const screen of screens)
      screen.names = new Set(
        edits.flatMap((edit) => [...namesAfter(screen.names, after, edit)]),
      )
    now = after
  }
  const namesNow = () => screens.map((screen) => ({ screen, ...screen }))

  function editElsewhere() {
    const screen = random.pick(screens).seen
    const first = editDate(random, now, pickDate(random, now, screen))
    if (!first) return
    story.push(`elsewhere: ${first.title}`)
    // Another device can edit the same dates without knowing.
    const other = random.isTrue(0.3)
      ? editDate(random, now, pickDate(random, now, screen))
      : null
    if (other) story.push(`and without knowing: ${other.title}`)
    undos.push({ writes: first.plan.undo, before: namesNow() })
    if (other)
      deliver(receiveBoth(now, [first.plan.writes, other.plan.writes]), [
        first,
        other,
      ])
    else deliver(first.after, [first])
  }

  function undoLast() {
    const undo = undos.pop()
    if (!undo) return
    const { writes, before, own } = undo
    story.push(own ? "undo of the student" : "undo elsewhere")
    deliver(receiveBoth(now, [[], writes]), [undefined])
    for (const { screen, names: had } of before)
      screen.names = new Set([...screen.names, ...had])
    if (own) {
      details.seen = own
      count.undone += 1
    }
  }

  /** The student edits the date of the details, and the plan names what they show then. */
  function editHere() {
    const shown = datesOf(now).find(
      (one) =>
        one.event.id === details.seen.open.event &&
        one.startsAt.getTime() === details.seen.shownAt.getTime(),
    )
    if (!shown || !isOneOf(details.names, shown.event, shown.startsAt)) return
    const picked = { date: shown, dates: datesOf(now), target: shown.startsAt }
    const one = editDate(random, now, picked)
    if (!one?.seen) return
    story.push(`the student: ${one.title}`)
    const own = details.seen
    undos.push({ writes: one.plan.undo, before: namesNow(), own })
    deliver(one.after, [one])
    const event = eventOf(now, `#${one.plan.event}`)!
    details.seen = one.seen
    details.names = new Set(namesOf(event, one.savedAt, one.seen))
    count.own += 1
  }

  /** What each screen shows of what arrived. */
  async function look(): Promise<string | null> {
    const all = datesOf(now)
    for (const screen of screens) {
      const found = await findDate(now, screen.seen)
      const right = all.filter((one) =>
        isOneOf(screen.names, one.event, one.startsAt),
      )
      const isFound = ({ event: { id }, startsAt: at }: (typeof all)[0]) =>
        id === found?.event && at.getTime() === found.startsAt.getTime()
      // An event that lost its name must be the same one, at the same moment.
      const isThen = (one: (typeof all)[0]) =>
        isId(storedName(one.event, one.startsAt)) &&
        one.event.id === screen.seen.open.event &&
        one.startsAt.getTime() === screen.seen.shownAt.getTime()
      const isRight = all.some(
        (one) => isFound(one) && (right.includes(one) || isThen(one)),
      )
      const name = screen === details ? "the details" : "the form"
      if (found && !isRight)
        return [
          ...story,
          `${name}: ${keyOf(found)} is not ${[...screen.names].join(" or ")}`,
        ].join("\n  ")
      count[found ? "found" : "gone"] += 1
      if (!found && right.length > 0) count.closed += 1
      const isDecoy = (one: ShownDate<SeriesEvent>) =>
        !right.includes(one) &&
        STUDENT.isSameDay(one.startsAt, screen.seen.shownAt)
      if (all.some(isDecoy)) count.decoys += 1
      if (screen.seen.open.day !== null && found?.seen.open.day === null)
        count.stopped += 1
      if (screen !== details) continue
      if (!found) return null
      details.seen = found.seen
      // Kept as an ordinary event since: its id is its name.
      if (found.seen.open.day === null)
        details.names = new Set([...details.names, `#${found.event}`])
      story.push(
        `shown: ${keyOf(found)}, ${found.seen.open.day ? "in a series" : "alone"}`,
      )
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
export async function playRounds(rounds: number, findDate: FindDate) {
  const count = newCount()
  const faults: string[] = []
  for (let seed = 1; seed <= rounds; seed += 1) {
    const fault = await playRound(seed, findDate, count)
    if (fault) faults.push(fault)
  }
  return { faults, count }
}
