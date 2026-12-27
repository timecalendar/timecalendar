import { all, bringBack, type Case, sync } from "./cases"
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
  plain,
  remove,
  save,
  second,
  shows,
  task,
  third,
  undo,
} from "./seriesEditScripts"

// What only long runs of random scripts met, about once in a thousand, each in a short one.

const judo = { title: "Judo" }
const yoga = { title: "Yoga" }
const pool = { place: "Pool" }
const water = { notes: "Bring water" }
const toLast = [sync(laptop), sync(phone)]
const tablet = 2
const friday = "2026-10-09"

const club4: Action = {
  a: "addEvent",
  d: laptop,
  title: "Club",
  day: first,
  hour: ["18:00", 90],
  repeat: { until: fourth },
}
const threeDays: Action = {
  a: "addEvent",
  d: laptop,
  title: "Club",
  day: first,
  hour: ["18:00", 90],
  repeat: { until: last, weekdays: [4, 5, 6] },
}

/** A date that shows again, or no longer, or twice. */
const DATES: readonly Case[] = [
  devices(
    "one event is deleted here, and changed there: one takes the deletion back, the other takes the offer",
    [
      remove(laptop, first, 0),
      sync(laptop),
      save(phone, first, 0, {
        ...pool,
        repeat: { unit: "week", until: second },
      }),
      sync(phone),
      undo(laptop),
      bringBack(phone),
      ...toLast,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-08 18:00 Club, Pool",
        "10-15 18:00 Club, Pool",
      ),
      meets("undoneMeanwhile"),
    ),
    { start: plain },
  ),
  devices(
    "the series is cut from Friday here, and all go to Saturday there",
    [
      save(phone, first, "all", { repeat: { weekdays: [6] } }),
      save(laptop, friday, "following", {
        ...pool,
        repeat: { unit: "day", every: 6 },
      }),
      ...toLast,
    ],
    all(
      shows(
        "10-09 18:00 Club, Pool",
        "10-10 18:00 Club",
        "10-17 18:00 Club",
        "10-24 18:00 Club",
        "10-31 18:00 Club",
      ),
      meets("partMadeMeanwhile", "coveredPart"),
    ),
    { start: threeDays },
  ),
  devices(
    "Jamais on one date on both, and there it repeats again, on other days",
    [
      save(laptop, second, "following", never),
      save(phone, second, "following", never),
      save(phone, second, 0, { repeat: { unit: "week", until: last } }),
      save(phone, second, "all", { repeat: { weekdays: [1, 2] } }),
      ...toLast,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-19 18:00 Club",
        "10-20 18:00 Club",
        "10-26 18:00 Club",
        "10-27 18:00 Club",
        "11-02 18:00 Club",
        "11-03 18:00 Club",
      ),
      meets("ruleReplaced"),
    ),
  ),
  devices(
    "a changed date repeats and is deleted here, then Jamais, and all get a place and other days there",
    [
      save(laptop, second, "this", { hour: ["09:00", 60] }),
      ...toLast,
      save(laptop, first, "all", { repeat: { unit: "day", every: 6 } }),
      save(laptop, second, 0, { repeat: { unit: "day", every: 4 } }),
      remove(laptop, second, 0),
      save(phone, first, "all", { ...pool, repeat: { weekdays: [5, 7] } }),
      save(laptop, "2026-10-19", "following", never),
      ...toLast,
    ],
    all(
      shows(
        "10-09 18:00 Club, Pool",
        "10-11 18:00 Club, Pool",
        "10-16 18:00 Club, Pool",
        "10-18 18:00 Club, Pool",
        "10-19 09:00 Club, Pool",
        "10-23 18:00 Club, Pool",
        "10-25 18:00 Club, Pool",
        "10-30 18:00 Club, Pool",
        "11-01 18:00 Club, Pool",
      ),
      meets("ruleReplaced"),
    ),
  ),
  devices(
    "a date is deleted here, both cut the series on one day, and one of the two parts gets a later end",
    [
      remove(phone, fourth, "this"),
      save(laptop, second, "following", judo),
      save(phone, second, "following", yoga),
      sync(phone),
      sync(laptop),
      save(laptop, second, "all", { repeat: { until: "2026-11-12" } }),
      ...toLast,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Judo",
        "10-15 18:00 Yoga",
        "10-22 18:00 Judo",
        "10-22 18:00 Yoga",
        "11-05 18:00 Judo",
        "11-05 18:00 Yoga",
        "11-12 18:00 Judo",
      ),
      meets("sameDayParts"),
    ),
  ),
]

/** Both make one event repeat, and one of them types a task on its first date. */
const STARTED_TWICE: readonly Case[] = [
  ...inBothOrders(
    "one event repeats here, with a task on its first date, and starts a day later there",
    {
      laptop: [
        save(laptop, first, 0, { repeat: { unit: "week", until: second } }),
        task(laptop, first, "Racket"),
      ],
      phone: [
        save(phone, first, 0, { days: 1 }),
        save(phone, friday, 0, {
          repeat: { unit: "week", until: "2026-10-16" },
        }),
      ],
    },
    all(
      shows(
        "10-08 18:00 Club, [Racket]",
        "10-09 18:00 Club",
        "10-16 18:00 Club",
      ),
      meets("startedTwice", "ruleReplaced"),
    ),
    laptop,
    plain,
  ),
  ...[toLast, toLast.toReversed()].map((order) =>
    devices(
      `Jamais is taken back here, with a task on that date, which repeats again there, and the ${order === toLast ? "laptop" : "phone"} syncs first`,
      [
        save(laptop, first, "following", never),
        sync(laptop),
        remove(phone, second, "this"),
        sync(phone),
        undo(laptop),
        task(laptop, first, "Racket"),
        save(phone, first, 0, { repeat: { unit: "week", until: second } }),
        ...order,
      ],
      all(
        shows(
          "10-08 18:00 Club",
          "10-08 18:00 Club, [Racket]",
          "10-15 18:00 Club",
        ),
        meets("startedTwice", "ruleReplaced"),
      ),
    ),
  ),
]

/**
 * The date that Jamais kept repeats on both devices, and one of them has a changed date of
 * the old series: the event starts another family there, and its dates all show.
 */
const REPEATS_ON_BOTH = [toLast, toLast.toReversed()].map((order) =>
  devices(
    `Jamais here, then every week on both, with a changed date there and a task on the first one, and the ${order === toLast ? "laptop" : "phone"} syncs first`,
    [
      save(laptop, first, "following", never),
      sync(laptop),
      save(phone, third, "this", pool),
      sync(phone),
      save(laptop, first, 0, { repeat: { unit: "week", until: fourth } }),
      task(laptop, first, "Racket"),
      save(phone, first, 0, { repeat: { unit: "week", until: fourth } }),
      ...order,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-08 18:00 Club, [Racket]",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-22 18:00 Club, Pool",
        "10-29 18:00 Club",
      ),
      meets("startedTwice"),
    ),
  ),
)

/** The date is new for both, and the name that it gets with the other days must stay. */
const NAMED_AGAIN = inBothOrders(
  "the first date gets notes here and all go to Wednesdays from it, and it gets a place there",
  {
    laptop: [
      save(laptop, first, "this", water),
      save(laptop, first, "all", { repeat: { weekdays: [3] } }),
    ],
    phone: [save(phone, first, "this", pool)],
  },
  all(
    shows(
      "10-14 18:00 Club, Pool, Bring water",
      "10-21 18:00 Club",
      "10-28 18:00 Club",
      "11-04 18:00 Club",
    ),
    meets(),
  ),
)

/** A text that stays on one of two events, or that no date shows. */
const TEXTS: readonly Case[] = [
  devices(
    "the first date goes and Jamais on the next one here, and the others get two notes there, the second ones from that date on",
    [
      sync(tablet),
      remove(laptop, first, "this"),
      save(phone, second, "all", water),
      save(phone, second, "following", { notes: "Shoes" }),
      task(tablet, second, "Racket"),
      save(laptop, second, "following", never),
      sync(tablet),
      ...toLast,
      sync(tablet),
    ],
    all(
      shows(
        "10-15 18:00 Club, Bring water",
        "10-15 18:00 Club, [Racket]",
        "10-22 18:00 Club, Shoes",
        "10-29 18:00 Club, Shoes",
        "11-05 18:00 Club, Shoes",
      ),
      meets("partMadeMeanwhile", "jamaisKept", "dateMadeMeanwhile", "twoCuts"),
    ),
    { devices: 3 },
  ),
  devices(
    "a changed date is deleted here with all, and gets a place there before all get another one, then its hour",
    [
      save(phone, second, "following", water),
      save(phone, second, "this", { notes: "Shoes" }),
      task(laptop, second, "Racket"),
      remove(laptop, fourth, "all"),
      save(phone, second, "this", pool),
      sync(laptop),
      save(phone, first, "all", { place: "Stadium" }),
      sync(phone),
      save(phone, second, "this", { hour: ["09:00", 60] }),
      ...toLast,
    ],
    all(
      shows(
        "10-15 09:00 Club, Bring water",
        "10-22 18:00 Club, Bring water",
        "10-29 18:00 Club, Bring water",
        "11-05 18:00 Club, Bring water",
      ),
      meets("partOfDeletedSeries", "seriesDeleted"),
    ),
  ),
  devices(
    "a date is deleted here and the later ones get notes, and that date is changed alone there",
    [
      save(laptop, second, "following", { repeat: { until: "2026-11-12" } }),
      save(laptop, first, 0, never),
      remove(laptop, second, "this"),
      save(laptop, third, "following", { ...never, ...water }),
      save(phone, second, "all", {
        repeat: { unit: "week", weekdays: [2, 3, 4] },
      }),
      sync(laptop),
      sync(phone),
      save(phone, second, "following", never),
      ...toLast,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-13 18:00 Club",
        "10-14 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club, Bring water",
      ),
      meets(),
    ),
  ),
  devices(
    "all get notes from a changed date here, then Jamais and the series goes, and Jamais there",
    [
      task(phone, first, "Racket"),
      save(laptop, third, "following", never),
      save(phone, first, "all", water),
      save(phone, third, "following", never),
      remove(phone, first, "all"),
      ...toLast,
    ],
    all(shows("10-22 18:00 Club, Bring water"), meets()),
  ),
  devices(
    "two dates left get a title here, then Jamais, and the first one goes, and Jamais on the last there",
    [
      task(phone, last, "Racket"),
      save(laptop, last, "following", never),
      save(phone, fourth, "following", judo),
      save(phone, fourth, "following", never),
      remove(phone, fourth, "this"),
      ...toLast,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "11-05 18:00 Club, [Racket]",
      ),
      meets("copyLost"),
    ),
  ),
  devices(
    "both cut the series on one day, the part with one date gets a task here, and a place there",
    [
      save(phone, third, "following", { ...judo, repeat: { every: 2 } }),
      save(laptop, third, "following", yoga),
      sync(phone),
      sync(laptop),
      task(laptop, third, "Racket"),
      save(phone, third, "all", pool),
      ...toLast,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Yoga",
        "10-22 18:00 Judo, [Racket]",
        "10-29 18:00 Yoga",
      ),
      meets(
        "hiddenMeanwhile",
        "partMadeMeanwhile",
        "dateMadeMeanwhile",
        "twoCuts",
      ),
    ),
    { start: club4 },
  ),
  devices(
    "all get a title here and the first date, which has a task, is deleted, and Jamais on the next one there",
    [
      task(laptop, first, "Racket"),
      ...toLast,
      save(laptop, first, "all", judo),
      remove(laptop, first, "this"),
      save(phone, second, "following", never),
      ...toLast,
    ],
    all(
      shows("10-15 18:00 Club"),
      meets("hiddenMeanwhile", "dateMadeMeanwhile"),
    ),
  ),
  devices(
    "a title typed for all on a series that was cut there: one deletes a part, the other types on the last date",
    [
      save(phone, second, "following", { hour: ["09:00", 60] }),
      save(laptop, second, "this", yoga),
      save(laptop, second, "all", judo),
      sync(phone),
      ...toLast,
      remove(laptop, first, "all"),
      save(phone, second, "this", { title: "Chess" }),
      ...toLast,
    ],
    all(
      shows(
        "10-15 18:00 Chess",
        "10-22 09:00 Club",
        "10-29 09:00 Club",
        "11-05 09:00 Club",
      ),
      meets("dateMadeMeanwhile"),
    ),
  ),
  devices(
    "a place typed for the next dates: one date is on its own there, and the others get another place",
    [
      save(phone, fourth, "all", { repeat: { until: "2026-10-24" } }),
      sync(phone),
      save(laptop, third, "following", pool),
      sync(laptop),
      save(laptop, third, "this", { place: "Hall" }),
      save(laptop, fourth, 0, {
        place: "Court",
        repeat: { weekdays: [1, 3, 6, 7] },
      }),
      ...toLast,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club, Hall",
        "10-31 18:00 Club, Court",
        "11-01 18:00 Club, Court",
        "11-02 18:00 Club, Court",
        "11-04 18:00 Club, Court",
      ),
      meets("hiddenMeanwhile"),
    ),
  ),
]

export const SERIES_RARE_CASES: readonly Case[] = [
  ...DATES,
  ...STARTED_TWICE,
  ...REPEATS_ON_BOTH,
  ...NAMED_AGAIN,
  ...TEXTS,
]
