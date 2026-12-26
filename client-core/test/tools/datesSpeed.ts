import {
  datesBetween,
  type DatedEvent,
  intlClock,
  nextDate,
  type Repeat,
} from "../../src/events"

// Time to give the dates of 60 series of ten years over six weeks, near their start and
// near their end, with a date removed and a date changed in each: the heaviest calendar
// that the plan of the repeating events names.

const SERIES = 60
const WARM_UP = 20
const RUNS = 101
const DAY = 24 * 60 * 60 * 1000
const HOUR = 60 * 60 * 1000
const FIRST_DAY = Date.UTC(2026, 9, 12)

const dayAt = (rank: number) =>
  new Date(FIRST_DAY + rank * DAY).toISOString().slice(0, 10)

const eventAt = (
  id: string,
  day: number,
  rest: Pick<DatedEvent, "repeat" | "partOf">,
): DatedEvent => {
  const startsAt = FIRST_DAY + day * DAY + (6 + (day % 12)) * HOUR
  return {
    id,
    time: {
      startsAt: new Date(startsAt),
      endsAt: new Date(startsAt + 2 * HOUR),
    },
    ...rest,
  }
}

/** Series that start on 60 days in a row, so on every day of the week. */
function makeContent(rule: Partial<Repeat>) {
  const ranks = Array.from({ length: SERIES }, (_, rank) => rank)
  const nameAfter = (rank: number, dates: number) => ({
    event: `series-${rank}`,
    day: dayAt(rank + 7 * dates),
  })
  return {
    events: ranks.flatMap((rank) => [
      eventAt(`series-${rank}`, rank, {
        repeat: {
          from: dayAt(rank),
          shift: 0,
          every: 1,
          unit: "week",
          weekdays: null,
          until: dayAt(rank + 3652),
          zone: "Europe/Paris",
          ...rule,
        },
      }),
      eventAt(`changed-${rank}`, rank + 15, { partOf: nameAfter(rank, 2) }),
    ]),
    marks: ranks.map((rank) => ({ date: nameAfter(rank, 1), hidden: true })),
  }
}

const CONTENTS = {
  "every week": makeContent({}),
  "every day": makeContent({ unit: "day" }),
}
const STARTS = { "first weeks": 0, "ten years later": 3500 }

const median = (values: number[]) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0

const rows: Record<string, Record<string, number | string>> = {}
for (const [rule, content] of Object.entries(CONTENTS))
  for (const [when, start] of Object.entries(STARTS)) {
    const from = new Date(FIRST_DAY + start * DAY)
    const to = new Date(from.getTime() + 42 * DAY)
    const between: number[] = []
    const next: number[] = []
    let found = 0
    for (let turn = 0; turn < WARM_UP + RUNS; turn += 1) {
      const begin = performance.now()
      found = datesBetween(content, { from, to }, intlClock).length
      const middle = performance.now()
      nextDate(content, from, intlClock)
      const end = performance.now()
      if (turn < WARM_UP) continue
      between.push(middle - begin)
      next.push(end - middle)
    }
    rows[`${rule}, ${when}`] = {
      dates: found,
      "datesBetween (ms)": median(between).toFixed(2),
      "slowest (ms)": Math.max(...between).toFixed(2),
      "nextDate (ms)": median(next).toFixed(2),
    }
  }
console.log(`Median of ${RUNS} runs, ${SERIES} series of ten years, six weeks`)
console.table(rows)
