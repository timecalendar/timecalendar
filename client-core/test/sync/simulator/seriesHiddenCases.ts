import { all, type Case, restoreServer, sync } from "./cases"
import type { Action } from "./script"
import {
  devices,
  exam,
  first,
  fourth,
  inBothOrders,
  laptop,
  last,
  meets,
  never,
  offersPlace,
  phone,
  plain,
  remove,
  save,
  second,
  shows,
  task,
  third,
  undo,
  weekly,
} from "./seriesEditScripts"

// What one device types on dates that another one takes away: where the student still reads
// it, and the few cases of `design.md` where it shows nowhere, or on the next date.

const fourDays: Action = {
  a: "addEvent",
  d: laptop,
  title: "Club",
  day: first,
  hour: ["18:00", 90],
  repeat: { until: fourth, weekdays: [2, 4, 5, 6] },
}
const judo = { title: "Judo" }
const pool = { place: "Pool" }
const water = { notes: "Bring water" }

/** The text is on an event that shows once, and another device gave that event a rule. */
const TYPED_ONCE: readonly Case[] = [
  devices(
    "an event has new notes here, and repeats there with a task on each date, then Jamais here",
    [
      save(laptop, first, "this", water),
      save(phone, first, 0, { repeat: { unit: "week", until: second } }),
      task(phone, first, "Racket"),
      task(phone, second, "Ball"),
      sync(laptop),
      sync(phone),
      sync(laptop),
      save(laptop, first, 0, never),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows("10-08 18:00 Club, [Racket]", "10-15 18:00 Club, [Ball]"),
      meets("typedOnce"),
    ),
    { start: plain },
  ),
  devices(
    "the same with a changed date that its series gives no more",
    [
      save(laptop, third, "this", { place: "Stadium" }),
      save(laptop, first, "all", { repeat: { until: second } }),
      sync(laptop),
      sync(phone),
      save(laptop, third, "this", water),
      save(phone, third, 0, { repeat: { unit: "week", until: fourth } }),
      task(phone, third, "Racket"),
      task(phone, fourth, "Ball"),
      sync(laptop),
      sync(phone),
      sync(laptop),
      save(laptop, third, 0, never),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club, Stadium, [Racket]",
        "10-29 18:00 Club, Stadium, [Ball]",
      ),
      meets("typedOnce"),
    ),
  ),
]

const again: Action = save(laptop, first, 0, {
  repeat: { unit: "week", until: second },
})
/** The student typed it, and made the event repeat later. Another device had seen neither. */
const TYPED_THEN_RULED: readonly Case[] = [
  devices(
    "notes on the date that Jamais kept here, which repeats again later, and there that date goes and the next one has a new place",
    [
      save(laptop, first, "following", never),
      save(laptop, first, 0, water),
      again,
      remove(phone, first, "this"),
      save(phone, second, "this", pool),
      sync(laptop),
      sync(phone),
    ],
    all(shows("10-15 18:00 Club, Pool"), meets("typedOnce")),
  ),
  devices(
    "the same, and the other device leaves the second date",
    [
      save(laptop, first, "following", never),
      save(laptop, first, 0, water),
      again,
      remove(phone, first, "this"),
      sync(laptop),
      sync(phone),
    ],
    all(shows("10-15 18:00 Club, Bring water"), meets("startHidden")),
  ),
]

/** A date is deleted here, and a new rule moves it there. */
const MOVED: readonly Case[] = [
  ...inBothOrders(
    "a date gets another hour and is deleted here, and it is an exam there, before the series goes to Saturday",
    {
      laptop: [
        save(laptop, third, "this", { hour: ["20:00", 90] }),
        remove(laptop, third, "this"),
      ],
      phone: [
        exam(phone, third),
        save(phone, third, "all", { repeat: { weekdays: [6] } }),
      ],
    },
    all(
      shows(
        "10-10 18:00 Club",
        "10-17 18:00 Club",
        "10-24 18:00 Club",
        "10-31 18:00 Club",
      ),
      meets("deletedThenMoved"),
    ),
  ),
  ...inBothOrders(
    "a date of the series is deleted here, and all go to Saturday from that date there",
    {
      laptop: [remove(laptop, third, "this")],
      phone: [save(phone, third, "all", { repeat: { weekdays: [6] } })],
    },
    all(
      shows(
        "10-10 18:00 Club",
        "10-17 18:00 Club",
        "10-24 18:00 Club",
        "10-31 18:00 Club",
      ),
      meets(),
    ),
  ),
]

/** The last date is changed alone (D03), so what is typed there is on an event of its own. */
const LAST_DATE: readonly Case[] = [
  ...inBothOrders(
    "the last date has a new title here, and is deleted there",
    {
      laptop: [save(laptop, last, "this", judo)],
      phone: [remove(phone, last, "this")],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Judo",
      ),
      meets("dateKept"),
    ),
  ),
  ...inBothOrders(
    "the last date has a new title here, and a task there",
    {
      laptop: [save(laptop, last, "this", judo)],
      phone: [task(phone, last, "Racket")],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Judo, [Racket]",
      ),
      meets(),
    ),
  ),
  ...inBothOrders(
    "the last date has a new title here, and is an exam there",
    {
      laptop: [save(laptop, last, "this", judo)],
      phone: [exam(phone, last)],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Judo",
      ),
      meets(),
    ),
  ),
  // "The following ones" would be the second answer, for a series of one date.
  ...inBothOrders(
    "a title typed on the last date gets the second answer here, and that date is deleted there",
    {
      laptop: [save(laptop, last, 1, judo)],
      phone: [remove(phone, last, "this")],
    },
    all(
      shows(
        "10-08 18:00 Judo",
        "10-15 18:00 Judo",
        "10-22 18:00 Judo",
        "10-29 18:00 Judo",
      ),
      meets(),
    ),
  ),
]

/** Each date that would show the text was taken away by a device that had not seen it. */
const NOWHERE: readonly Case[] = [
  ...inBothOrders(
    "the only date left has notes for the series here, and is deleted there",
    {
      laptop: [
        save(laptop, second, "following", never),
        save(laptop, first, "all", water),
      ],
      phone: [remove(phone, first, "this")],
    },
    all(shows("10-15 18:00 Club"), meets("hiddenMeanwhile")),
  ),
  ...inBothOrders(
    "the only date left, which has a task, gets a place with the series here, and another one alone there",
    {
      laptop: [
        save(laptop, second, "following", never),
        task(laptop, first, "Racket"),
        save(laptop, first, "all", pool),
      ],
      phone: [save(phone, first, "this", { place: "Stadium" })],
    },
    all(
      shows("10-08 18:00 Club, Stadium, [Racket]", "10-15 18:00 Club"),
      meets("hiddenMeanwhile"),
    ),
  ),
  ...inBothOrders(
    "the following ones have a new title here, and are deleted one by one there",
    {
      laptop: [save(laptop, fourth, "following", judo)],
      phone: [remove(phone, fourth, "this"), remove(phone, last, "this")],
    },
    all(
      shows("10-08 18:00 Club", "10-15 18:00 Club", "10-22 18:00 Club"),
      meets("hiddenMeanwhile"),
    ),
  ),
  ...inBothOrders(
    "the following ones have a new title here, and a place, an exam and a task one by one there",
    {
      laptop: [save(laptop, third, "following", judo)],
      phone: [
        save(phone, third, "this", pool),
        exam(phone, fourth),
        task(phone, last, "Racket"),
      ],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club, Pool",
        "10-29 18:00 Club",
        "11-05 18:00 Club, [Racket]",
      ),
      meets("hiddenMeanwhile", "dateMadeMeanwhile"),
    ),
  ),
  devices(
    "Jamais then a title on the first date here, and that date is changed alone there, where the series ends later",
    [
      save(laptop, first, "following", never),
      save(laptop, first, 0, judo),
      save(phone, first, "this", pool),
      remove(phone, second, "following"),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows("10-08 18:00 Club, Pool"),
      meets("typedOnce", "dateMadeMeanwhile"),
    ),
  ),
  ...inBothOrders(
    "a new title and a new end on the open day here, and that date is deleted there",
    {
      laptop: [
        save(laptop, third, "following", {
          ...judo,
          repeat: { until: third },
        }),
      ],
      phone: [remove(phone, third, "this")],
    },
    all(
      shows("10-08 18:00 Club", "10-15 18:00 Club"),
      meets("hiddenMeanwhile"),
    ),
  ),
  ...[[laptop, phone] as const, [phone, laptop] as const].map((order) =>
    devices(
      `the later dates have their own titles, and the one before is deleted there, and the ${order[0] === laptop ? "laptop" : "phone"} syncs first`,
      [
        save(phone, fourth, "this", { title: "Yoga" }),
        save(phone, last, "this", { title: "Match" }),
        sync(phone),
        sync(laptop),
        save(laptop, third, "following", judo),
        remove(phone, third, "this"),
        ...order.map((d) => sync(d)),
      ],
      all(
        shows(
          "10-08 18:00 Club",
          "10-15 18:00 Club",
          "10-29 18:00 Yoga",
          "11-05 18:00 Match",
        ),
        meets("hiddenMeanwhile"),
      ),
    ),
  ),
  ...inBothOrders(
    "notes with Jamais on an event that repeats again here, where all but one date go, and that one has a new place there",
    {
      laptop: [
        save(laptop, first, "following", { ...never, ...water }),
        save(laptop, first, 0, { repeat: { unit: "week", until: second } }),
        remove(laptop, first, "this"),
      ],
      phone: [save(phone, second, "this", pool)],
    },
    all(shows("10-15 18:00 Club, Pool"), meets("hiddenMeanwhile")),
  ),
  ...inBothOrders(
    "a task then a place and a new end on one date here, and that date repeats with another place there",
    {
      laptop: [
        task(laptop, second, "Racket"),
        save(laptop, second, "following", {
          place: "Stadium",
          repeat: { until: second },
        }),
      ],
      phone: [
        save(phone, second, "following", never),
        save(phone, second, 0, {
          ...pool,
          repeat: { unit: "week", until: third },
        }),
      ],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club, Pool, [Racket]",
        "10-22 18:00 Club, Pool",
      ),
      meets("hiddenMeanwhile"),
    ),
  ),
  // The exam copied the title, and the account keeps the copy that came first.
  devices(
    "the following ones move with a new title and one is an exam there, and the series is cut on both sides here",
    [
      save(phone, second, "following", { ...judo, days: -2 }),
      exam(phone, "2026-10-13"),
      save(laptop, third, "following", { title: "Yoga" }),
      save(laptop, second, "following", never),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Yoga",
        "10-29 18:00 Yoga",
        "11-05 18:00 Yoga",
      ),
      meets("hiddenMeanwhile", "dateMadeMeanwhile", "twoCuts"),
    ),
  ),
]

const untilFourth: Action = save(laptop, first, 0, {
  repeat: { ...weekly.repeat, until: fourth },
})
const typed = [
  task(phone, first, "Racket"),
  save(phone, first, 0, judo),
] as const

/** An event that starts to repeat: what another device writes on it shows on the first date. */
const NEXT_DATE: readonly Case[] = [
  ...inBothOrders(
    "an event repeats here, and it has a task there",
    {
      laptop: [untilFourth],
      phone: [task(phone, first, "Racket")],
    },
    all(
      shows(
        "10-08 18:00 Club, [Racket]",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
      ),
      meets(),
    ),
    laptop,
    plain,
  ),
  ...inBothOrders(
    "an event repeats here and its first date is deleted, and it has a task and a title there",
    {
      laptop: [untilFourth, remove(laptop, first, "this")],
      phone: typed,
    },
    all(
      shows(
        "10-15 18:00 Judo, [Racket]",
        "10-22 18:00 Judo",
        "10-29 18:00 Judo",
      ),
      meets("startHidden"),
    ),
    laptop,
    plain,
  ),
  ...inBothOrders(
    "an event repeats here and its first two dates are deleted, and it has a task and a title there",
    {
      laptop: [
        untilFourth,
        remove(laptop, first, "this"),
        remove(laptop, second, "this"),
      ],
      phone: typed,
    },
    all(
      shows("10-22 18:00 Judo, [Racket]", "10-29 18:00 Judo"),
      meets("startHidden"),
    ),
    laptop,
    plain,
  ),
  ...inBothOrders(
    "an event repeats here and its first date moves after the next one, and it has a task and a title there",
    {
      laptop: [untilFourth, save(laptop, first, "this", { days: 8 })],
      phone: typed,
    },
    all(
      shows(
        "10-15 18:00 Judo, [Racket]",
        "10-16 18:00 Club",
        "10-22 18:00 Judo",
        "10-29 18:00 Judo",
      ),
      meets("startHidden", "dateMadeMeanwhile"),
    ),
    laptop,
    plain,
  ),
  devices(
    "the date that shows a task of the series gets a title later",
    [
      untilFourth,
      remove(laptop, first, "this"),
      task(phone, first, "Racket"),
      sync(laptop),
      sync(phone),
      sync(laptop),
      save(laptop, second, "this", judo),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-15 18:00 Judo, [Racket]",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
      ),
      meets("startHidden"),
    ),
    { start: plain },
  ),
  devices(
    "a date after the one that shows a task of the series gets a title later",
    [
      untilFourth,
      remove(laptop, first, "this"),
      task(phone, first, "Racket"),
      sync(laptop),
      sync(phone),
      sync(laptop),
      save(laptop, third, "this", judo),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-15 18:00 Club, [Racket]",
        "10-22 18:00 Judo",
        "10-29 18:00 Club",
      ),
      meets("startHidden"),
    ),
    { start: plain },
  ),
  devices(
    "Jamais on the first date here, and it has a task, and there that date goes and the next one is an exam",
    [
      save(laptop, first, "following", never),
      task(laptop, first, "Racket"),
      remove(phone, first, "this"),
      save(phone, third, "following", { ...never, ...water }),
      exam(phone, second),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows("10-15 18:00 Club, [Racket]", "10-22 18:00 Club, Bring water"),
      meets("startHidden", "dateKept"),
    ),
  ),
]

/** Students who read a text replace it, or a date keeps what it had. */
const REPLACED: readonly Case[] = [
  devices(
    "each device replaces the title of some dates, and nobody reads the first one again",
    [
      save(laptop, third, "following", judo),
      sync(laptop),
      sync(phone),
      save(phone, fourth, "following", { title: "Yoga" }),
      save(laptop, third, "this", { title: "Karate" }),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Karate",
        "10-29 18:00 Yoga",
        "11-05 18:00 Yoga",
      ),
      meets(),
    ),
  ),
  devices(
    "a title is replaced on the series here, and there on the date that had a copy of it",
    [
      save(laptop, first, "all", judo),
      sync(laptop),
      sync(phone),
      exam(laptop, fourth),
      save(laptop, first, "following", never),
      save(laptop, first, 0, { title: "Yoga" }),
      save(phone, fourth, "this", { title: "Match" }),
      sync(phone),
      sync(laptop),
    ],
    all(shows("10-08 18:00 Yoga", "10-29 18:00 Match"), meets()),
  ),
  devices(
    "Jamais on the first date left of a part here, and a new title from that date on there",
    [
      save(phone, third, "following", pool),
      sync(phone),
      sync(laptop),
      remove(phone, third, "this"),
      remove(phone, second, "this"),
      save(laptop, fourth, "following", judo),
      save(phone, fourth, "following", { ...never, ...water }),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-29 18:00 Club, Pool, Bring water",
        "11-05 18:00 Judo, Pool",
      ),
      meets("dateMadeMeanwhile", "twoCuts"),
    ),
  ),
  ...inBothOrders(
    "a new place from the second date on here, and other days of the week there",
    {
      laptop: [save(laptop, "2026-10-10", "following", pool)],
      phone: [
        save(phone, "2026-10-10", "all", { repeat: { weekdays: [2, 7] } }),
      ],
    },
    all(
      shows(
        "10-10 18:00 Club, Pool",
        "10-11 18:00 Club",
        "10-13 18:00 Club",
        "10-18 18:00 Club",
        "10-20 18:00 Club",
        "10-25 18:00 Club",
        "10-27 18:00 Club",
      ),
      meets("partMadeMeanwhile", "ruleReplaced"),
    ),
    laptop,
    fourDays,
  ),
  devices(
    "the server comes back from a backup, and a date is changed alone before the new place shows",
    [
      restoreServer,
      { a: "step", d: phone, fate: "ok" },
      save(laptop, first, "all", pool),
      sync(laptop),
      { a: "step", d: phone, fate: "ok" },
      save(phone, second, "this", water),
      sync(phone),
      sync(laptop),
    ],
    all(
      shows(
        "10-08 18:00 Club, Pool",
        "10-15 18:00 Club, Bring water",
        "10-22 18:00 Club, Pool",
        "10-29 18:00 Club, Pool",
        "11-05 18:00 Club, Pool",
      ),
      meets("restoredMeanwhile"),
    ),
  ),
]

const court = { place: "Court" }
const poolThenCut = [
  save(laptop, first, "all", pool),
  save(laptop, third, "following", judo),
  sync(laptop),
  sync(phone),
]

/** An undo takes away the part that its cut made, with the copies that were in it. */
const UNCUT: readonly Case[] = [
  devices(
    "a place, then a cut that is taken back, and meanwhile the phone types another place on the first part",
    [
      ...poolThenCut,
      save(phone, first, "all", court),
      undo(laptop),
      sync(phone),
      sync(laptop),
    ],
    all(
      shows(
        "10-08 18:00 Club, Court",
        "10-15 18:00 Club, Court",
        "10-22 18:00 Club, Court",
        "10-29 18:00 Club, Court",
        "11-05 18:00 Club, Court",
      ),
      meets(),
    ),
  ),
  devices(
    "a place, then a cut that is taken back, and meanwhile the phone types another place on the new part",
    [
      ...poolThenCut,
      save(phone, third, "all", court),
      undo(laptop),
      sync(phone),
      sync(laptop),
    ],
    all(
      shows(
        "10-08 18:00 Club, Pool",
        "10-15 18:00 Club, Pool",
        "10-22 18:00 Club, Pool",
        "10-29 18:00 Club, Pool",
        "11-05 18:00 Club, Pool",
      ),
      offersPlace(phone, "Court"),
      meets(),
    ),
  ),
]

export const SERIES_HIDDEN_CASES: readonly Case[] = [
  ...UNCUT,
  ...TYPED_ONCE,
  ...TYPED_THEN_RULED,
  ...MOVED,
  ...LAST_DATE,
  ...NOWHERE,
  ...NEXT_DATE,
  ...REPLACED,
]
