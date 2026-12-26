import type { Weekday } from "../../../src/events"
import { all, type Case, sync } from "./cases"
import type { Action } from "./script"
import {
  devices,
  first,
  fourth,
  inBothOrders,
  laptop,
  last,
  meets,
  never,
  phone,
  remove,
  save,
  second,
  shows,
  task,
  third,
  undo,
} from "./seriesEditScripts"

// What nothing prevents when two or three devices change one series before they sync: the
// open risks of `design.md`, one by one. A repair of one of them must change a script here.

const tablet = 2
const judo = { title: "Judo" }
const pool = { place: "Pool" }
const water = { notes: "Bring water" }
const weekly = (weekdays: readonly Weekday[]) => ({
  repeat: { unit: "week" as const, weekdays, until: last },
})

/** What was typed is on a series that shows nowhere, or no longer where it was typed. */
const NOWHERE: readonly Case[] = [
  ...inBothOrders(
    "the first date goes, then the others get a title here, and a new place from the next one on there",
    {
      laptop: [
        remove(laptop, first, "this"),
        save(laptop, second, "all", judo),
      ],
      phone: [save(phone, second, "following", pool)],
    },
    all(
      shows(
        "10-15 18:00 Club, Pool",
        "10-22 18:00 Club, Pool",
        "10-29 18:00 Club, Pool",
        "11-05 18:00 Club, Pool",
      ),
      meets("hiddenMeanwhile", "partMadeMeanwhile"),
    ),
  ),
  ...inBothOrders(
    "the first date goes, then the others get a title here, and are deleted there",
    {
      laptop: [
        remove(laptop, first, "this"),
        save(laptop, second, "all", judo),
      ],
      phone: [remove(phone, second, "following")],
    },
    all(shows(), meets("hiddenMeanwhile")),
  ),
]

/** The rule that is typed last stays, so each order has an end of its own. */
const inTurn = (
  name: string,
  edits: Record<"laptop" | "phone", readonly Action[]>,
  checks: Record<"laptop" | "phone", Case["check"]>,
  options: { start?: Action } = {},
): readonly Case[] => [
  devices(
    `${name}, and the laptop comes first`,
    [...edits.laptop, ...edits.phone, sync(laptop), sync(phone)],
    checks.laptop,
    options,
  ),
  devices(
    `${name}, and the phone comes first`,
    [...edits.phone, ...edits.laptop, sync(phone), sync(laptop)],
    checks.phone,
    options,
  ),
]

/** Nobody could read the title when the date that showed went, or got another one. */
const GONE_SINCE: readonly Case[] = [laptop, phone].flatMap((one) => {
  const other = one === laptop ? phone : laptop
  const order = `and the ${one === laptop ? "laptop" : "phone"} syncs first`
  const hidden = [
    remove(laptop, third, "following"),
    sync(laptop),
    sync(phone),
    save(phone, second, "this", pool),
    remove(phone, first, "this"),
    save(laptop, first, "all", judo),
    sync(one),
    sync(other),
    sync(one),
  ]
  return [
    devices(
      `a title shows nowhere, and the date that shows is deleted later, ${order}`,
      [...hidden, remove(laptop, second, 0), sync(laptop), sync(phone)],
      all(shows(), meets("hiddenMeanwhile", "seriesDeleted")),
    ),
    devices(
      `a title shows nowhere, and the date that shows gets another one later, ${order}`,
      [
        ...hidden,
        save(laptop, second, 0, {
          title: "Yoga",
          repeat: { unit: "week" },
        }),
        sync(laptop),
        sync(phone),
      ],
      all(shows("10-15 18:00 Yoga, Pool"), meets("hiddenMeanwhile")),
    ),
  ]
})

/** Its first Saturday is after the end that the other device gave to the series. */
const OTHER_DAYS: readonly Case[] = inTurn(
  "an event kept by Jamais repeats on Saturdays here, and the series ends there",
  {
    laptop: [
      save(laptop, second, "this", pool),
      save(laptop, first, "following", never),
      save(laptop, first, 0, { ...judo, ...weekly([6]) }),
    ],
    phone: [remove(phone, second, "following")],
  },
  {
    laptop: all(
      shows("10-15 18:00 Club, Pool"),
      meets("hiddenMeanwhile", "dateKept", "ruleReplaced"),
    ),
    phone: all(
      shows(
        "10-10 18:00 Judo",
        "10-15 18:00 Club, Pool",
        "10-17 18:00 Judo",
        "10-24 18:00 Judo",
        "10-31 18:00 Judo",
      ),
      meets("dateKept"),
    ),
  },
)

/** Nobody could read the title, and "Jamais" removes the series that held it. */
const JAMAIS_SINCE: readonly Case[] = [laptop, phone].map((one) => {
  const other = one === laptop ? phone : laptop
  return devices(
    `a title shows nowhere, and the only date gets Jamais later, and the ${one === laptop ? "laptop" : "phone"} syncs first`,
    [
      remove(laptop, second, "following"),
      sync(laptop),
      sync(phone),
      save(phone, first, 0, judo),
      task(laptop, first, "Racket"),
      sync(one),
      sync(other),
      sync(one),
      save(laptop, first, 0, never),
      sync(laptop),
      sync(phone),
    ],
    all(shows("10-08 18:00 Club, [Racket]"), meets("hiddenMeanwhile")),
  )
})

const twoDays: Action = {
  a: "addEvent",
  d: laptop,
  title: "Club",
  day: first,
  hour: ["18:00", 90],
  repeat: { until: last, weekdays: [4, 5] },
}
/** The first series takes the days of the part, which had notes. */
const MOVED_PAST: readonly Case[] = inBothOrders(
  "notes from the second date on here, and that date changes there, then all go to a later day",
  {
    laptop: [save(laptop, "2026-10-09", "following", water)],
    phone: [
      save(phone, "2026-10-09", "this", pool),
      save(phone, first, "all", { repeat: { weekdays: [2] } }),
    ],
  },
  all(
    shows(
      "10-09 18:00 Club, Pool",
      "10-13 18:00 Club",
      "10-20 18:00 Club",
      "10-27 18:00 Club",
      "11-03 18:00 Club",
    ),
    meets("hiddenMeanwhile", "dateMadeMeanwhile", "partMadeMeanwhile"),
  ),
  laptop,
  twoDays,
)

const ORDERS = [
  [laptop, phone, tablet],
  [laptop, tablet, phone],
  [phone, laptop, tablet],
  [phone, tablet, laptop],
  [tablet, laptop, phone],
  [tablet, phone, laptop],
]
/** Three devices: one gives the event its rule again, and another hides its only date. */
const onThree = (
  name: string,
  typed: Action,
  check: NonNullable<Case["check"]>,
) =>
  ORDERS.map((order) =>
    devices(
      `Jamais then ${name} here, that date is deleted there, and a third device ends the series, in the order ${order.join(", ")}`,
      [
        sync(tablet),
        save(laptop, first, "following", never),
        typed,
        remove(phone, first, "this"),
        remove(tablet, second, "following"),
        ...order.map((one) => sync(one)),
        ...order.map((one) => sync(one)),
      ],
      all(shows(), check),
      { devices: 3 },
    ),
  )
const THREE: readonly Case[] = [
  ...onThree("a task", task(laptop, first, "Racket"), meets("taskHidden")),
  ...onThree("a title", save(laptop, first, 0, judo), meets("typedOnce")),
]

/** Two devices: the one that typed the task cuts the series after that date. */
const CUT_AFTER_TASK: readonly Case[] = inBothOrders(
  "Jamais, a task, and new notes from the next date on here, and there Jamais is undone and that date is deleted",
  {
    laptop: [
      save(phone, first, "following", { ...never, ...water }),
      save(laptop, first, "following", { ...never, ...water }),
      undo(phone),
      task(laptop, first, "Racket"),
      sync(phone),
      sync(laptop),
      save(laptop, second, "following", { notes: "Bring shoes" }),
    ],
    phone: [remove(phone, first, "this")],
  },
  all(
    shows(
      "10-15 18:00 Club, Bring shoes",
      "10-22 18:00 Club, Bring shoes",
      "10-29 18:00 Club, Bring shoes",
      "11-05 18:00 Club, Bring shoes",
    ),
    meets("taskHidden", "coveredPart"),
  ),
)

const threeDays: Action = {
  a: "addEvent",
  d: laptop,
  title: "Club",
  day: first,
  hour: ["18:00", 90],
  repeat: { until: last, weekdays: [2, 4, 6] },
}
/** The notes are typed in the save that chooses Jamais. */
const IN_ONE_SAVE: readonly Case[] = [
  ...inTurn(
    "Jamais with notes here, and that date is deleted there",
    {
      laptop: [save(laptop, first, "following", { ...never, ...water })],
      phone: [remove(phone, first, "this"), remove(phone, third, "following")],
    },
    {
      laptop: all(
        shows("10-15 18:00 Club, Bring water"),
        meets("ruleReplaced", "startHidden"),
      ),
      phone: all(shows("10-08 18:00 Club, Bring water"), meets("jamaisKept")),
    },
  ),
  ...inTurn(
    "Jamais with notes on the first date of other days here, and that date is deleted with the following ones there",
    {
      laptop: [
        save(laptop, first, "all", { repeat: { weekdays: [2, 3] } }),
        save(laptop, "2026-10-13", "following", { ...never, ...water }),
      ],
      phone: [remove(phone, "2026-10-10", "following")],
    },
    {
      laptop: all(
        shows("10-08 18:00 Club, Bring water"),
        meets("ruleReplaced", "startHidden"),
      ),
      phone: all(shows("10-13 18:00 Club, Bring water"), meets("jamaisKept")),
    },
    { start: threeDays },
  ),
]

const DATE_BACK: readonly Case[] = inBothOrders(
  "a deleted date shows again: Jamais on the first date there, and a new place before that date here",
  {
    laptop: [
      remove(laptop, fourth, "this"),
      sync(laptop),
      sync(phone),
      save(laptop, third, "following", pool),
    ],
    phone: [save(phone, first, "following", never)],
  },
  all(
    shows(
      "10-08 18:00 Club",
      "10-22 18:00 Club, Pool",
      "10-29 18:00 Club, Pool",
      "11-05 18:00 Club, Pool",
    ),
    meets("twoCuts", "hiddenDateBack"),
  ),
)

const COPY: readonly Case[] = [
  ...inTurn(
    "a title for the series, a task and Jamais here, and a task on that date there",
    {
      laptop: [
        remove(laptop, second, "following"),
        save(laptop, first, 0, judo),
        task(laptop, first, "Racket"),
        save(laptop, first, 0, never),
      ],
      phone: [task(phone, first, "Ball")],
    },
    {
      laptop: all(shows("10-08 18:00 Judo, [Ball, Racket]"), meets()),
      phone: all(shows("10-08 18:00 Club, [Ball, Racket]"), meets("copyLost")),
    },
  ),
  // Jamais could send its own values to keep Judo above. Chess, typed there, would be lost.
  ...inBothOrders(
    "a task and Jamais on the only date left here, and a new title on that date there",
    {
      laptop: [
        remove(laptop, second, "following"),
        task(laptop, first, "Racket"),
        save(laptop, first, 0, never),
      ],
      phone: [save(phone, first, "this", { title: "Chess" })],
    },
    all(shows("10-08 18:00 Chess, [Racket]"), meets()),
  ),
]

/** A changed date that is left alone moves, then repeats: its task is on its first date. */
const repeatsAgain = (weekdays: readonly Weekday[]) => [
  task(phone, second, "Racket"),
  remove(phone, first, "this"),
  remove(phone, third, "following"),
  save(phone, second, 0, { days: -2 }),
  save(phone, 0, 0, weekly(weekdays)),
  sync(phone),
  sync(laptop),
]
const TASK_ALONG: readonly Case[] = [
  devices(
    "the only date left moves to a Tuesday, then repeats on that day and two others",
    repeatsAgain([2, 4, 7]),
    all(
      shows(
        "10-13 18:00 Club, [Racket]",
        "10-15 18:00 Club",
        "10-18 18:00 Club",
        "10-20 18:00 Club",
        "10-22 18:00 Club",
        "10-25 18:00 Club",
        "10-27 18:00 Club",
        "10-29 18:00 Club",
        "11-01 18:00 Club",
        "11-03 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets(),
    ),
  ),
  devices(
    "the only date left moves to a Tuesday, then repeats on other days",
    repeatsAgain([3, 4, 5]),
    all(
      shows(
        "10-14 18:00 Club, [Racket]",
        "10-15 18:00 Club",
        "10-16 18:00 Club",
        "10-21 18:00 Club",
        "10-22 18:00 Club",
        "10-23 18:00 Club",
        "10-28 18:00 Club",
        "10-29 18:00 Club",
        "10-30 18:00 Club",
        "11-04 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets(),
    ),
  ),
]

export const SERIES_ACCEPTED_CASES: readonly Case[] = [
  ...NOWHERE,
  ...GONE_SINCE,
  ...JAMAIS_SINCE,
  ...MOVED_PAST,
  ...OTHER_DAYS,
  ...THREE,
  ...CUT_AFTER_TASK,
  ...IN_ONE_SAVE,
  ...DATE_BACK,
  ...COPY,
  ...TASK_ALONG,
]
