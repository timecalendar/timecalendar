import {
  copyClass,
  getClassMarkKey,
  indexTimetable,
  matchClassMarks,
  type TimetableClass,
} from "../../src/classes"

// Time to read a timetable of 5,000 classes and to find 500 marks on it.

const CLASSES = 5000
const EDITS = 500
const WARM_UP = 20
const RUNS = 101
const HOUR = 3_600_000
const SAVED_CALENDARS = [{ id: "cal-0" }, { id: "cal-1" }, { id: "cal-2" }]

type Place = { title: string; hours: number; location: string | null }

function makeTimetable(
  placeOf: (rank: number) => Place,
  uidOf = (rank: number) => `ADE6050${rank}`,
  calendars = 3,
): TimetableClass[] {
  return Array.from({ length: CLASSES }, (_, rank) => {
    const { title, hours, location } = placeOf(rank)
    const start = Date.UTC(2026, 8, 1) + hours * HOUR
    return {
      uid: uidOf(rank),
      title,
      start: new Date(start).toISOString(),
      location,
      calendarId: `cal-${rank % calendars}`,
    }
  })
}

const course = (rank: number): Place => ({
  title: `INF${rank % 200} Modélisation GR${rank % 4} TD`,
  hours: Math.floor(rank / 10) * 12,
  location: `Amphi ${rank % 40}`,
})
const twin = (): Place => ({ title: "Projet", hours: 0, location: null })

/** 5,000 classes with the same id, then as many others with that id. */
const withOneId = (calendars: number): [TimetableClass[], TimetableClass[]] => [
  makeTimetable(course, () => "1", calendars),
  makeTimetable(
    (rank) => ({ ...twin(), title: `New ${rank}`, hours: rank * 2 + 1 }),
    () => "1",
    calendars,
  ),
]

const SCENARIOS: Record<string, [TimetableClass[], TimetableClass[]]> = {
  "nothing changed": [makeTimetable(course), makeTimetable(course)],
  "every class moved": [
    makeTimetable(course),
    makeTimetable((rank) => ({ ...course(rank), hours: rank * 2 + 1 })),
  ],
  "every id is new": [
    makeTimetable(course),
    makeTimetable(course, (rank) => `new-${rank}`),
  ],
  "5,000 twins, every id is new": [
    makeTimetable(twin),
    makeTimetable(twin, (rank) => `new-${rank}`),
  ],
  "5,000 twins, every one moved": [
    makeTimetable(twin),
    makeTimetable((rank) => ({ ...twin(), hours: rank })),
  ],
  "one id in three calendars, none agrees": withOneId(3),
  "one id in one calendar, none agrees": withOneId(1),
}

const median = (values: number[]) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0

const rows: Record<string, Record<string, number | string>> = {}
for (const [name, [before, after]] of Object.entries(SCENARIOS)) {
  const edited = indexTimetable(before, SAVED_CALENDARS)
  const records = Array.from({ length: EDITS }, (_, rank) => {
    const event = before[rank * (CLASSES / EDITS)]
    const key = event && getClassMarkKey(event)
    if (!event || !key) throw new Error("No class to mark")
    return { key, class: copyClass(event, edited), hidden: true }
  })
  const read: number[] = []
  const find: number[] = []
  const total: number[] = []
  let found = 0
  for (let turn = 0; turn < WARM_UP + RUNS; turn += 1) {
    const start = performance.now()
    const timetable = indexTimetable(after, SAVED_CALENDARS)
    const middle = performance.now()
    const { notFound } = matchClassMarks(records, timetable)
    const end = performance.now()
    found = EDITS - notFound.length
    if (turn < WARM_UP) continue
    read.push(middle - start)
    find.push(end - middle)
    total.push(end - start)
  }
  rows[name] = {
    found,
    "read (ms)": median(read).toFixed(2),
    "find (ms)": median(find).toFixed(2),
    "total (ms)": median(total).toFixed(2),
    "slowest (ms)": Math.max(...total).toFixed(2),
  }
}
console.log(`Median of ${RUNS} runs, ${EDITS} marks, ${CLASSES} classes`)
console.table(rows)
