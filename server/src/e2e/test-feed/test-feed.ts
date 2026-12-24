export const TEST_FEED_VERSIONS = [
  "first",
  "renumbered",
  "moved",
  "renamed",
  "cancelled",
  "back",
] as const

export type TestFeedVersion = (typeof TEST_FEED_VERSIONS)[number]

/** Which ids the school gives its classes: the original ones, or new ones. */
export type TestFeedIds = "original" | "renumbered"

export type TestFeedState = { version: TestFeedVersion; ids: TestFeedIds }

export const FIRST_TEST_FEED_STATE: TestFeedState = {
  version: "first",
  ids: "original",
}

/**
 * A school keeps its ids while it moves, renames or cancels a class, so only
 * these two versions choose the ids. The others keep the ones already served.
 */
export const selectTestFeedVersion = (
  current: TestFeedState,
  version: TestFeedVersion,
): TestFeedState => {
  if (version === "first") return FIRST_TEST_FEED_STATE
  if (version === "renumbered") return { version, ids: "renumbered" }
  return { version, ids: current.ids }
}

type FeedEvent = {
  uid: string
  title: string
  location: string
  startsAt: Date
  endsAt: Date
}

type WeeklyClass = {
  slot: string
  title: string
  location: string
  /** 0 is Monday. */
  day: number
  /** UTC, and each class lasts two hours. */
  hour: number
}

const WEEKLY_CLASSES: WeeklyClass[] = [
  {
    slot: "maths",
    title: "Mathématiques CM",
    location: "Amphi A",
    day: 0,
    hour: 8,
  },
  {
    slot: "english-1",
    title: "Anglais TD",
    location: "Salle B12",
    day: 1,
    hour: 8,
  },
  {
    slot: "english-2",
    title: "Anglais TD",
    location: "Salle B14",
    day: 1,
    hour: 8,
  },
  {
    slot: "programming",
    title: "Programmation TP",
    location: "Salle C3",
    day: 2,
    hour: 13,
  },
  {
    slot: "physics",
    title: "Physique TD",
    location: "Salle D21",
    day: 3,
    hour: 9,
  },
  {
    slot: "exam",
    title: "Examen de mathématiques",
    location: "Amphi A",
    day: 4,
    hour: 8,
  },
]

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const WEEK_MS = 7 * DAY_MS
// 1970-01-05, the first Monday of the Unix epoch.
const FIRST_MONDAY_MS = 4 * DAY_MS

const FIRST_WEEK = -1
const LAST_WEEK = 4
const NEXT_WEEK = 1

const SHIFTED_SLOTS = ["maths", "programming", "exam"]

const uidOf = (slot: string, week: number, ids: TestFeedIds) => {
  if (ids === "original") return `test-feed-${slot}-${week}`
  // Half of the courses take the id of their class a week later, as in a school
  // file where a session is removed. The other half gets ids never seen. With
  // new ids everywhere, a comparison by id alone could still notice that the
  // school renumbered its file, and the feed would not catch it.
  return SHIFTED_SLOTS.includes(slot)
    ? `test-feed-${slot}-${week + 1}`
    : `test-feed-new-${slot}-${week}`
}

/**
 * One invented timetable, from last week to four weeks ahead. Every date comes
 * from the week number, so the feed says the same thing all week long and never
 * runs out. The version changes a single class: physics, next week.
 */
export const buildTestFeedEvents = (
  { version, ids }: TestFeedState,
  now = new Date(),
): FeedEvent[] => {
  const currentWeek = Math.floor((now.getTime() - FIRST_MONDAY_MS) / WEEK_MS)
  const events: FeedEvent[] = []

  for (let offset = FIRST_WEEK; offset <= LAST_WEEK; offset++) {
    const week = currentWeek + offset
    for (const { slot, title, location, day, hour } of WEEKLY_CLASSES) {
      const startsAt = new Date(
        FIRST_MONDAY_MS + week * WEEK_MS + day * DAY_MS + hour * HOUR_MS,
      )
      const event = {
        uid: uidOf(slot, week, ids),
        title,
        location,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 2 * HOUR_MS),
      }

      if (slot === "physics" && offset === NEXT_WEEK) {
        if (version === "cancelled") continue
        if (version === "moved") {
          event.startsAt = new Date(event.startsAt.getTime() + 5 * HOUR_MS)
          event.endsAt = new Date(event.endsAt.getTime() + 5 * HOUR_MS)
        }
        if (version === "renamed") event.title = "Travaux dirigés de physique"
        if (version === "back") event.uid = `test-feed-back-${slot}-${week}`
      }

      events.push(event)
    }
  }

  return events
}

const icalTimestamp = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z")

export const buildTestFeed = (state: TestFeedState, now = new Date()): string =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TimeCalendar//Test feed//FR",
    "CALSCALE:GREGORIAN",
    ...buildTestFeedEvents(state, now).flatMap((event) => [
      "BEGIN:VEVENT",
      `UID:${event.uid}`,
      `DTSTAMP:${icalTimestamp(now)}`,
      `DTSTART:${icalTimestamp(event.startsAt)}`,
      `DTEND:${icalTimestamp(event.endsAt)}`,
      `SUMMARY:${event.title}`,
      `LOCATION:${event.location}`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ].join("\r\n")
