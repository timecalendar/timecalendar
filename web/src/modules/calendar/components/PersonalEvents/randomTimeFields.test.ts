import { afterAll, beforeAll, expect, it, vi } from "vitest"
import {
  createRandom,
  type Random,
} from "../../../../../../client-core/test/sync/simulator/script"
import { daysAfter, fromDateTimeText, toDateTimeText } from "./dateTimeText"
import {
  type EventTimeFields,
  fieldsOf,
  hasEndDate,
  withDayTyped,
  withEndText,
  withFieldLeft,
  withStartText,
  withTimeNow,
} from "./eventTimeFields"

// Random forms, from fixed seeds: the day of the start is cleared, hours and days are typed
// in any order, the event changes elsewhere in between, and the day is typed back. An end
// that was typed is saved as it was typed, and an hour that nobody typed is the one of the event.

/** The event, as the other device has it. */
type Event = { day: string; start: string; nights: number; end: string }
/** An end as it is on screen. Without a date, the form shows one for both. */
type End = { date: string | null; time: string }

/** What the student did, as they see it. */
type Student = {
  start: string | null
  end: End | null
  /** The day when it was cleared: an end typed before goes with the start. */
  cleared: string
  /** The end was typed before, and then the start: it is moved, and not typed. */
  isEndMoved: boolean
  isEndTypedSince: boolean
}

// The hours of an event are whole ones, so that what is typed is never the same.
const eventOf = (random: Random): Event => ({
  day: random.pick(["2026-10-13", "2026-10-14", "2026-10-15"]),
  start: random.pick(["08:00", "10:00", "13:00"]),
  nights: random.isTrue(0.3) ? 1 : 0,
  end: random.pick(["14:00", "17:00", "20:00"]),
})
const timeOf = ({ day, start, nights, end }: Event) => ({
  startsAt: fromDateTimeText({ date: day, time: start }),
  endsAt: fromDateTimeText({ date: daysAfter(day, nights), time: end }),
})
const nameOf = ({ day, start, nights, end }: Event) =>
  `event ${day} ${start} > ${daysAfter(day, nights)} ${end}`
const DAYS = ["2026-10-12", "2026-10-13", "2026-10-14", "2026-10-16"]
const STARTS = ["07:15", "09:15", "12:15"]
const ENDS = ["11:30", "16:30", "21:30"]
const END_DAYS = ["2026-10-18", "2026-10-19", "2026-10-21"]

const endOnScreen = (fields: EventTimeFields): End => ({
  date: hasEndDate(fields) ? fields.end.text.date : null,
  time: fields.end.text.time,
})
const daysFrom = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/** The end to save once this day is typed, or null when the start moved it. */
function endExpected(student: Student, event: Event, day: string) {
  const { start, end, cleared, isEndMoved, isEndTypedSince } = student
  if (end) {
    if (isEndMoved) return null
    const moved = isEndTypedSince ? 0 : daysFrom(cleared, day)
    const date = end.date === null ? day : daysAfter(end.date, moved)
    return fromDateTimeText({ date, time: end.time })
  }
  const { startsAt, endsAt } = timeOf({ ...event, day })
  if (start === null) return endsAt
  const typed = fromDateTimeText({ date: day, time: start })
  return new Date(typed.getTime() + endsAt.getTime() - startsAt.getTime())
}

function playForm(random: Random) {
  let event = eventOf(random)
  // As in `useEventTimeFields`: the fields as they were left, with the event of now.
  let left = fieldsOf(timeOf(event))
  const onScreen = () => withTimeNow(left, timeOf(event))
  const student: Student = {
    start: null,
    end: null,
    cleared: event.day,
    isEndMoved: false,
    isEndTypedSince: false,
  }
  const story = [nameOf(event)]

  const act = (isDayMissing: boolean) => {
    const name = random.pick(["start", "end", "end day", "event", "leave"])
    if (name === "leave") {
      left = withFieldLeft(left)
      story.push("left")
    } else if (name === "event") {
      const next = eventOf(random)
      event = random.isTrue(0.4) ? { ...event, end: next.end } : next
      story.push(nameOf(event))
    } else if (name === "start") {
      const time = random.pick([...STARTS, event.start])
      student.start = time === event.start ? null : time
      student.isEndMoved ||= student.end !== null && !student.isEndTypedSince
      left = withFieldLeft(withStartText(onScreen(), { time }))
      story.push(`start ${time}`)
    } else {
      const text =
        name === "end"
          ? { time: random.pick(ENDS) }
          : { date: random.pick(END_DAYS) }
      left = withFieldLeft(withEndText(onScreen(), text))
      student.end = endOnScreen(left)
      story.push(`end ${Object.values(text).join("")}`)
      student.isEndTypedSince = isDayMissing
      student.isEndMoved = false
    }
  }

  while (random.isTrue(0.4)) act(false)
  // What is on screen is what they want.
  const fields = onScreen()
  if (student.end) student.end = endOnScreen(fields)
  student.isEndMoved = false
  student.isEndTypedSince = false
  student.cleared = fields.day
  left = withFieldLeft(withDayTyped(fields, "", event.day))
  story.push("day cleared")
  const count = 1 + random.upTo(5)
  for (let step = 0; step < count; step += 1) act(true)
  const day = random.pick([student.cleared, event.day, ...DAYS])
  left = withFieldLeft(withDayTyped(onScreen(), day, event.day))
  story.push(`day ${day}`)
  return { fields: left, student, event, day, story: story.join(", ") }
}

const text = (moment: Date) => Object.values(toDateTimeText(moment)).join(" ")

vi.setConfig({ testTimeout: 60_000 })
beforeAll(() => void vi.stubEnv("TZ", "Europe/Paris"))
afterAll(() => void vi.unstubAllEnvs())

it("saves the end as it was typed, and the hours of the event where nobody typed", () => {
  const seen = { typed: 0, untouched: 0 }
  for (let seed = 1; seed <= 1500; seed += 1) {
    const { fields, student, event, day, story } = playForm(createRandom(seed))
    const why = `seed ${seed}: ${story}`
    const time = student.start ?? event.start
    expect(text(fields.start.value), why).toBe(`${day} ${time}`)
    const end = endExpected(student, event, day)
    if (end === null) continue
    seen[student.end ? "typed" : "untouched"] += 1
    expect(text(fields.end.value), why).toBe(text(end))
  }
  expect(Math.min(seen.typed, seen.untouched)).toBeGreaterThan(200)
})
